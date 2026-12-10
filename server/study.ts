import type { CardType, CardView, Note, Sentence, Settings, Span, Stats } from '../shared/types';
import type { DB } from './db';
import { wordKey } from './db';
import { findSpan, tokenize } from './nlp';
import { deserialize, grade, newCard, previews, serialize, State } from './srs';
import type { Grade } from 'ts-fsrs';

export const DEFAULT_SETTINGS: Settings = {
  newPerDay: 5,
  reminderTime: '20:30',
  furigana: 'unknown',
  voice: '',
  rate: 0.9,
  dayStartHour: 4,
  practiceWrite: true,
  hotkey: 'Control+Alt+J',
  speechModel: 'small-q5_1',
};

export function getSettings(db: DB): Settings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const s: Settings = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in s) (s as unknown as Record<string, unknown>)[r.key] = JSON.parse(r.value);
  return s;
}

export function putSettings(db: DB, patch: Partial<Settings>): Settings {
  const cur = getSettings(db);
  const next: Settings = { ...cur };
  if (patch.newPerDay !== undefined) next.newPerDay = clampInt(patch.newPerDay, 0, 50);
  if (patch.reminderTime !== undefined) next.reminderTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(patch.reminderTime) ? patch.reminderTime : '';
  if (patch.furigana !== undefined) next.furigana = ['all', 'unknown', 'none'].includes(patch.furigana) ? patch.furigana : cur.furigana;
  if (patch.voice !== undefined) next.voice = String(patch.voice).slice(0, 200);
  if (patch.rate !== undefined) next.rate = Math.min(1.5, Math.max(0.5, Number(patch.rate) || 1));
  if (patch.dayStartHour !== undefined) next.dayStartHour = clampInt(patch.dayStartHour, 0, 12);
  if (patch.speechModel !== undefined && ['base-q5_1', 'small-q5_1', 'large-v3-turbo-q5_0'].includes(patch.speechModel)) next.speechModel = patch.speechModel;
  if (patch.practiceWrite !== undefined) next.practiceWrite = !!patch.practiceWrite;
  if (patch.hotkey !== undefined) next.hotkey = /^(?:(?:Control|Ctrl|Alt|Shift|Super|CommandOrControl)\+){1,3}[A-Z0-9]$/i.test(patch.hotkey) ? patch.hotkey : cur.hotkey;
  const up = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  db.transaction(() => {
    for (const [k, v] of Object.entries(next)) up.run(k, JSON.stringify(v));
  })();
  return next;
}

const clampInt = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));

/** Start / end of the study day that contains `now` (day rolls over at dayStartHour, local time). */
export function studyDay(now: Date, dayStartHour: number): { start: Date; end: Date } {
  const start = new Date(now);
  start.setHours(dayStartHour, 0, 0, 0);
  if (now < start) start.setDate(start.getDate() - 1);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

const iso = (d: Date) => d.toISOString();

export function stats(db: DB, now = new Date()): Stats {
  const s = getSettings(db);
  const { start, end } = studyDay(now, s.dayStartHour);
  const one = <T>(sql: string, ...a: unknown[]) => db.prepare(sql).get(...a) as T;
  const newToday = one<{ n: number }>('SELECT COUNT(*) n FROM notes WHERE introduced_at >= ?', iso(start)).n;
  const available = one<{ n: number }>('SELECT COUNT(*) n FROM notes WHERE introduced_at IS NULL').n;
  const days = (db.prepare('SELECT reviewed_at FROM reviews WHERE reviewed_at >= ? ORDER BY reviewed_at DESC').all(
    iso(new Date(start.getTime() - 400 * 86_400_000)),
  ) as { reviewed_at: string }[]).map((r) => studyDay(new Date(r.reviewed_at), s.dayStartHour).start.getTime());
  const daySet = new Set(days);
  const DAY = 86_400_000;
  let d = start.getTime();
  if (!daySet.has(d)) d -= DAY; // no review yet today: the streak is still alive from yesterday
  let streak = 0;
  while (daySet.has(d)) {
    streak++;
    d -= DAY;
  }
  const tf = s.practiceWrite ? '' : `AND type != 'write'`;
  const next = one<{ due: string } | undefined>(`SELECT MIN(due) due FROM cards WHERE due > ? ${tf}`, iso(now));
  return {
    dueNow: one<{ n: number }>(`SELECT COUNT(*) n FROM cards WHERE due <= ? ${tf}`, iso(now)).n,
    dueToday: one<{ n: number }>(`SELECT COUNT(*) n FROM cards WHERE due < ? ${tf}`, iso(end)).n,
    learning: one<{ n: number }>(`SELECT COUNT(*) n FROM cards WHERE state IN (1, 3) ${tf}`).n,
    newRemaining: Math.min(available, Math.max(0, s.newPerDay - newToday)),
    newToday,
    newPerDay: s.newPerDay,
    reviewsToday: one<{ n: number }>('SELECT COUNT(*) n FROM reviews WHERE reviewed_at >= ?', iso(start)).n,
    learned: one<{ n: number }>('SELECT COUNT(*) n FROM notes WHERE introduced_at IS NOT NULL').n,
    bank: one<{ n: number }>('SELECT COUNT(*) n FROM notes').n,
    streak,
    nextDue: next?.due ?? null,
  };
}

export function sentencesOf(db: DB, noteId: number): Sentence[] {
  return db.prepare('SELECT * FROM sentences WHERE note_id = ? ORDER BY ai, length(jp)').all(noteId) as Sentence[];
}

const NOTE_COLS = 'id, word, reading, han_viet, meaning_vi, meaning_en, usage, note, source, tags, rank, introduced_at, created_at';

export function getNote(db: DB, id: number): Note | undefined {
  return db.prepare(`SELECT ${NOTE_COLS} FROM notes WHERE id = ?`).get(id) as Note | undefined;
}

/** Next words to learn today (not yet introduced). */
export function newNotes(db: DB, now = new Date()): (Note & { sentences: Sentence[] })[] {
  const st = stats(db, now);
  const notes = db.prepare(`SELECT ${NOTE_COLS} FROM notes WHERE introduced_at IS NULL ORDER BY rank LIMIT ?`).all(st.newRemaining) as Note[];
  return notes.map((n) => ({ ...n, sentences: sentencesOf(db, n.id) }));
}

/** Mark a note as learned and create its cards (recognize + one cloze on the shortest sentence that contains it). */
export async function introduce(db: DB, noteId: number, now = new Date()): Promise<{ cards: number }> {
  const note = getNote(db, noteId);
  if (!note) throw new Error('Không tìm thấy từ.');
  let clozeSentence: number | null = null;
  const sentences = sentencesOf(db, noteId);
  for (const s of sentences) {
    if (findSpan(s.jp, note.word, await tokenize(s.jp))) {
      clozeSentence = s.id;
      break;
    }
  }
  const c = newCard(now);
  const ins = db.prepare('INSERT OR IGNORE INTO cards (note_id, sentence_id, type, due, state, fsrs) VALUES (?, ?, ?, ?, ?, ?)');
  let n = 0;
  db.transaction(() => {
    db.prepare('UPDATE notes SET introduced_at = COALESCE(introduced_at, ?) WHERE id = ?').run(iso(now), noteId);
    n += ins.run(noteId, null, 'recognize', iso(now), c.state, serialize(c)).changes;
    if (clozeSentence) n += ins.run(noteId, clozeSentence, 'cloze', iso(new Date(now.getTime() + 1000)), c.state, serialize(c)).changes;
    // writing starts the next day: the first session stays short
    const w = writeSentence(sentences, clozeSentence);
    if (w) n += ins.run(noteId, w, 'write', iso(new Date(now.getTime() + WRITE_DELAY_MS)), c.state, serialize(c)).changes;
  })();
  return { cards: n };
}

const WRITE_DELAY_MS = 20 * 3600_000;

/** Sentence for the writing card: has a translation, not the cloze one when possible, shortest. */
function writeSentence(sentences: Sentence[], clozeId: number | null): number | null {
  const withVi = sentences.filter((s) => s.vi && s.jp.length <= 80);
  return (withVi.find((s) => s.id !== clozeId) ?? withVi[0])?.id ?? null;
}

/** Notes learned before writing cards existed (or that got a sentence later) get one, due now. */
export function ensureWriteCards(db: DB, now = new Date()): number {
  const rows = db
    .prepare(
      `SELECT n.id, (SELECT sentence_id FROM cards c WHERE c.note_id = n.id AND c.type = 'cloze') cloze FROM notes n
       WHERE n.introduced_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cards c WHERE c.note_id = n.id AND c.type = 'write')`,
    )
    .all() as { id: number; cloze: number | null }[];
  const ins = db.prepare('INSERT OR IGNORE INTO cards (note_id, sentence_id, type, due, state, fsrs) VALUES (?, ?, ?, ?, ?, ?)');
  let n = 0;
  db.transaction(() => {
    for (const r of rows) {
      const w = writeSentence(sentencesOf(db, r.id), r.cloze);
      if (!w) continue;
      const c = newCard(now);
      n += ins.run(r.id, w, 'write', iso(now), c.state, serialize(c)).changes;
    }
  })();
  return n;
}

/** Learning-step cards due within this window may be shown early when nothing else is due. */
const LEARN_AHEAD_MS = 20 * 60_000;

interface CardRow {
  id: number;
  note_id: number;
  sentence_id: number | null;
  type: CardType;
  due: string;
  state: number;
  fsrs: string;
}

/** SQL filter: writing cards only when the setting is on. */
export const typeFilter = (db: DB) => (getSettings(db).practiceWrite ? '' : `AND type != 'write'`);

export async function nextCard(db: DB, avoidNote: number | null, now = new Date()): Promise<CardView | null> {
  const tf = typeFilter(db);
  let row = db
    .prepare(`SELECT * FROM cards WHERE due <= ? ${tf} ORDER BY (note_id = ?), due LIMIT 1`)
    .get(iso(now), avoidNote ?? -1) as CardRow | undefined;
  let ahead = false;
  if (!row) {
    row = db
      .prepare(`SELECT * FROM cards WHERE due <= ? AND state IN (1, 3) ${tf} ORDER BY (note_id = ?), due LIMIT 1`)
      .get(iso(new Date(now.getTime() + LEARN_AHEAD_MS)), avoidNote ?? -1) as CardRow | undefined;
    ahead = !!row;
  }
  if (!row) return null;
  return cardView(db, row, ahead, now);
}

async function cardView(db: DB, row: CardRow, ahead: boolean, now: Date): Promise<CardView> {
  const note = getNote(db, row.note_id)!;
  const sentences = sentencesOf(db, row.note_id);
  let cloze: (Sentence & { span: Span }) | null = null;
  if (row.type === 'cloze' && row.sentence_id) {
    const s = sentences.find((x) => x.id === row.sentence_id);
    const span = s ? findSpan(s.jp, note.word, await tokenize(s.jp)) : null;
    if (s && span) cloze = { ...s, span };
  }
  const write = row.type === 'write' ? sentences.find((x) => x.id === row.sentence_id) ?? null : null;
  const card = deserialize(row.fsrs);
  return {
    id: row.id,
    type: cloze ? 'cloze' : write ? 'write' : 'recognize',
    write,
    state: row.state,
    reps: card.reps,
    ahead,
    note,
    sentences,
    cloze,
    previews: previews(card, now),
  };
}

export function gradeCard(db: DB, cardId: number, rating: number, now = new Date()) {
  if (![1, 2, 3, 4].includes(rating)) throw new Error('Mức chấm không hợp lệ.');
  const row = db.prepare('SELECT * FROM cards WHERE id = ?').get(cardId) as CardRow | undefined;
  if (!row) throw new Error('Không tìm thấy thẻ.');
  const next = grade(deserialize(row.fsrs), rating as Grade, now);
  db.transaction(() => {
    db.prepare('UPDATE cards SET fsrs = ?, due = ?, state = ? WHERE id = ?').run(serialize(next), iso(next.due), next.state, cardId);
    db.prepare('INSERT INTO reviews (card_id, rating, state_before, reviewed_at) VALUES (?, ?, ?, ?)').run(cardId, rating, row.state, iso(now));
  })();
  return { due: iso(next.due), state: next.state };
}

/** Bank lookups by dictionary form / surface. `known` = recognize card already in Review. */
export function bankIndex(db: DB, words: string[]): Map<string, { id: number; known: boolean }> {
  const keys = [...new Set(words.map(wordKey))];
  const out = new Map<string, { id: number; known: boolean }>();
  if (!keys.length) return out;
  const rows = db
    .prepare(
      `SELECT n.id, n.key, MAX(c.state = ${State.Review}) known FROM notes n
       LEFT JOIN cards c ON c.note_id = n.id AND c.type = 'recognize'
       WHERE n.key IN (${keys.map(() => '?').join(',')}) GROUP BY n.id`,
    )
    .all(...keys) as { id: number; key: string; known: number | null }[];
  for (const r of rows) out.set(r.key, { id: r.id, known: !!r.known });
  return out;
}

export function addNote(
  db: DB,
  b: { word: string; reading?: string; han_viet?: string; meaning_vi?: string; usage?: string; sentence?: string; sentence_vi?: string; ai?: boolean },
): Note {
  const word = String(b.word ?? '').trim();
  if (!word || word.length > 80) throw new Error('Từ không hợp lệ.');
  const key = wordKey(word);
  const exists = db.prepare('SELECT id FROM notes WHERE key = ?').get(key) as { id: number } | undefined;
  let id = exists?.id;
  db.transaction(() => {
    if (!id) {
      const min = (db.prepare('SELECT MIN(rank) r FROM notes WHERE introduced_at IS NULL').get() as { r: number | null }).r ?? 0;
      id = Number(
        db
          .prepare(
            `INSERT INTO notes (word, key, reading, han_viet, meaning_vi, usage, source, tags, rank)
             VALUES (?, ?, ?, ?, ?, ?, 'mine', 'mine', ?)`,
          )
          .run(word, key, b.reading || null, b.han_viet || null, b.meaning_vi || null, b.usage || null, min - 1).lastInsertRowid,
      );
    } else {
      // already in the bank but not learned yet → move to the front of the queue
      db.prepare(
        `UPDATE notes SET rank = COALESCE((SELECT MIN(rank) FROM notes WHERE introduced_at IS NULL), 0) - 1,
           reading = COALESCE(reading, ?), han_viet = COALESCE(han_viet, ?), meaning_vi = COALESCE(meaning_vi, ?)
         WHERE id = ? AND introduced_at IS NULL`,
      ).run(b.reading || null, b.han_viet || null, b.meaning_vi || null, id);
    }
    if (b.sentence?.trim()) {
      db.prepare('INSERT OR IGNORE INTO sentences (note_id, jp, vi, source, ai) VALUES (?, ?, ?, ?, ?)').run(
        id,
        b.sentence.trim(),
        b.sentence_vi?.trim() || null,
        'mine',
        b.ai ? 1 : 0,
      );
    }
  })();
  return getNote(db, id!)!;
}

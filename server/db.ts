import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export type DB = Database.Database;

/** Append-only: never edit a released step. */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE notes (
    id INTEGER PRIMARY KEY,
    word TEXT NOT NULL,
    key TEXT NOT NULL UNIQUE,
    reading TEXT,
    han_viet TEXT,
    meaning_vi TEXT,
    meaning_en TEXT,
    usage TEXT,
    note TEXT,
    source TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '',
    rank REAL NOT NULL,
    introduced_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX notes_new ON notes(introduced_at, rank);
  CREATE TABLE sentences (
    id INTEGER PRIMARY KEY,
    note_id INTEGER REFERENCES notes(id) ON DELETE CASCADE,
    jp TEXT NOT NULL,
    vi TEXT,
    source TEXT NOT NULL,
    ai INTEGER NOT NULL DEFAULT 0,
    UNIQUE(note_id, jp)
  );
  CREATE TABLE cards (
    id INTEGER PRIMARY KEY,
    note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    sentence_id INTEGER REFERENCES sentences(id) ON DELETE SET NULL,
    type TEXT NOT NULL,
    due TEXT NOT NULL,
    state INTEGER NOT NULL DEFAULT 0,
    fsrs TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(note_id, type)
  );
  CREATE INDEX cards_due ON cards(due);
  CREATE TABLE reviews (
    id INTEGER PRIMARY KEY,
    card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL,
    state_before INTEGER NOT NULL,
    reviewed_at TEXT NOT NULL
  );
  CREATE INDEX reviews_at ON reviews(reviewed_at);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE ai_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
  CREATE TABLE dict (id INTEGER PRIMARY KEY, word TEXT NOT NULL, reading TEXT NOT NULL, gloss TEXT NOT NULL);
  CREATE INDEX dict_word ON dict(word);
  CREATE INDEX dict_reading ON dict(reading);
  `,
  `
  CREATE TABLE speech_attempts (
    id INTEGER PRIMARY KEY,
    sentence_id INTEGER REFERENCES sentences(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    transcript TEXT NOT NULL,
    score INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX speech_sentence ON speech_attempts(sentence_id);
  `,
  `
  CREATE TABLE mistakes (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    context TEXT NOT NULL DEFAULT '',
    wrong TEXT NOT NULL,
    fix TEXT NOT NULL,
    why TEXT NOT NULL DEFAULT '',
    count INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    last_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    resolved_at TEXT,
    UNIQUE(kind, wrong, fix)
  );
  CREATE TABLE write_attempts (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    score INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE roleplays (
    id INTEGER PRIMARY KEY,
    scenario TEXT NOT NULL,
    title TEXT NOT NULL,
    brief TEXT NOT NULL DEFAULT '',
    messages TEXT NOT NULL DEFAULT '[]',
    summary TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE lessons (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    ord INTEGER NOT NULL
  );
  `,
  `
  CREATE TABLE translate_attempts (
    id INTEGER PRIMARY KEY,
    sentence_id INTEGER NOT NULL REFERENCES sentences(id) ON DELETE CASCADE,
    answer TEXT NOT NULL,
    score INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX translate_sentence ON translate_attempts(sentence_id);
  `,
  `
  -- "Cần học hôm nay": words / phrases the user picked (learnt on top of the daily quota, or re-reviewed today)
  ALTER TABLE notes ADD COLUMN wanted_at TEXT;
  CREATE INDEX notes_wanted ON notes(wanted_at) WHERE wanted_at IS NOT NULL;
  `,
  `
  -- review past translations: keep the AI verdict; writing cards are logged here too (via = 'card')
  ALTER TABLE translate_attempts ADD COLUMN grade TEXT;
  ALTER TABLE translate_attempts ADD COLUMN via TEXT NOT NULL DEFAULT 'translate';
  CREATE INDEX translate_created ON translate_attempts(created_at);
  `,
  `
  -- history of the "Bài học" exercises (right and wrong); detail = JSON snapshot: model answer, explanation, AI verdict
  CREATE TABLE drill_attempts (
    id INTEGER PRIMARY KEY,
    drill TEXT NOT NULL,
    grp TEXT NOT NULL DEFAULT '',
    prompt TEXT NOT NULL,
    answer TEXT NOT NULL,
    result TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX drill_created ON drill_attempts(created_at);
  -- wrong answers given before this table existed are known from the mistakes
  INSERT INTO drill_attempts (drill, grp, prompt, answer, result, detail, created_at)
  SELECT CASE WHEN context LIKE 'Sắc thái (%' THEN 'nuance' WHEN context LIKE 'Viết lại (%' THEN 'transform' ELSE 'particle' END,
    CASE WHEN context LIKE '%(%): %' THEN substr(context, instr(context, '(') + 1, instr(context, '): ') - instr(context, '(') - 1) ELSE '' END,
    CASE WHEN context LIKE '%(%): %' THEN substr(context, instr(context, '): ') + 3) ELSE context END,
    CASE WHEN wrong = '(bỏ qua)' THEN '' ELSE wrong END,
    CASE WHEN wrong = '(bỏ qua)' THEN 'skip' ELSE 'wrong' END,
    json_object('model', fix, 'explain', why), created_at
  FROM mistakes
  WHERE kind = 'grammar' AND (context LIKE 'Sắc thái (%' OR context LIKE 'Viết lại (%' OR context = 'が/を · られる/させる');
  `,
];

export function openDb(file: string): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  const version = db.pragma('user_version', { simple: true }) as number;
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[i]);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
  return db;
}

/** Dedupe key for a headword: NFKC, no spaces. */
export function wordKey(word: string): string {
  return word.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
}

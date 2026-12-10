/** P4 mistake notebook: corrections collected from writing, speaking, role-play, keigo and mail practice. */
import type { Issue, Mistake, MistakeKind, WeakWord } from '../shared/types';
import type { DB } from './db';
import { normalizeJp } from './features';
import { tokenize } from './nlp';

const now = () => new Date().toISOString();

/** Upsert: the same (kind, wrong, fix) again → count + 1 and back to open. */
export function recordMistakes(db: DB, kind: MistakeKind, context: string, issues: Issue[]): number {
  const up = db.prepare(
    `INSERT INTO mistakes (kind, context, wrong, fix, why) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(kind, wrong, fix) DO UPDATE SET count = count + 1, last_at = ?, resolved_at = NULL, context = excluded.context,
       why = CASE WHEN excluded.why != '' THEN excluded.why ELSE why END`,
  );
  let n = 0;
  db.transaction(() => {
    for (const x of issues) {
      const wrong = x.part.trim().slice(0, 200);
      const fix = x.fix.trim().slice(0, 200);
      if (!fix || normalizeJp(wrong) === normalizeJp(fix)) continue;
      up.run(kind, context.slice(0, 400), wrong, fix, x.why.trim().slice(0, 400), now());
      n++;
    }
  })();
  return n;
}

/** Score log for the stats page (writing cards, keigo rewrites, mails, role-play turns). */
export function recordScore(db: DB, kind: MistakeKind, score: number) {
  db.prepare('INSERT INTO write_attempts (kind, score) VALUES (?, ?)').run(kind, Math.round(Math.min(100, Math.max(0, score))));
}

export function listMistakes(db: DB, p: { status?: string; kind?: string }): Mistake[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (p.status === 'open') where.push('resolved_at IS NULL');
  if (p.status === 'done') where.push('resolved_at IS NOT NULL');
  if (p.kind) {
    where.push('kind = ?');
    args.push(p.kind);
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return db.prepare(`SELECT * FROM mistakes ${w} ORDER BY resolved_at IS NOT NULL, count DESC, last_at DESC LIMIT 300`).all(...args) as Mistake[];
}

export function countOpen(db: DB): number {
  return (db.prepare('SELECT COUNT(*) n FROM mistakes WHERE resolved_at IS NULL').get() as { n: number }).n;
}

export function resolveMistake(db: DB, id: number, resolved: boolean) {
  db.prepare('UPDATE mistakes SET resolved_at = ? WHERE id = ?').run(resolved ? now() : null, id);
}

export function deleteMistake(db: DB, id: number) {
  db.prepare('DELETE FROM mistakes WHERE id = ?').run(id);
}

const kana = async (s: string) => (await tokenize(normalizeJp(s))).map((t) => t.reading ?? t.surface).join('');

/** Retype the correction: same text or same reading → resolved. */
export async function practiceMistake(db: DB, id: number, answer: string): Promise<{ ok: boolean; mistake: Mistake }> {
  const m = db.prepare('SELECT * FROM mistakes WHERE id = ?').get(id) as Mistake | undefined;
  if (!m) throw new Error('Không tìm thấy lỗi.');
  const a = answer.trim();
  const ok = !!a && (normalizeJp(a) === normalizeJp(m.fix) || (await kana(a)) === (await kana(m.fix)));
  if (ok) resolveMistake(db, id, true);
  else db.prepare('UPDATE mistakes SET count = count + 1, last_at = ? WHERE id = ?').run(now(), id);
  return { ok, mistake: db.prepare('SELECT * FROM mistakes WHERE id = ?').get(id) as Mistake };
}

/** Words forgotten (rated "Quên") at least twice. */
export function weakWords(db: DB): WeakWord[] {
  return db
    .prepare(
      `SELECT n.id, n.word, n.reading, n.meaning_vi, COUNT(*) fails, MAX(r.reviewed_at) last_fail
       FROM reviews r JOIN cards c ON c.id = r.card_id JOIN notes n ON n.id = c.note_id
       WHERE r.rating = 1 GROUP BY n.id HAVING fails >= 2 ORDER BY fails DESC, last_fail DESC LIMIT 60`,
    )
    .all() as WeakWord[];
}

/** Bring every card of a word due now. */
export function relearn(db: DB, noteId: number): number {
  return db.prepare('UPDATE cards SET due = ? WHERE note_id = ?').run(now(), noteId).changes;
}

/** History of the "Bài học" exercises: every answer, right or wrong, with a snapshot of the question. */
import type { DrillAttempt, DrillKind, DrillResult, Issue } from '../shared/types';
import type { DB } from './db';

export const DRILLS: DrillKind[] = ['nuance', 'transform', 'particle', 'keigo', 'keigo-rewrite', 'mail'];
const RESULTS: DrillResult[] = ['correct', 'acceptable', 'wrong', 'skip'];
type Detail = Omit<DrillAttempt, 'id' | 'at' | 'drill' | 'grp' | 'prompt' | 'answer' | 'result'>;
export type DrillInput = Pick<DrillAttempt, 'drill' | 'prompt' | 'answer' | 'result' | 'model'> & Partial<Omit<DrillAttempt, 'id' | 'at'>>;

const s = (v: unknown, n = 600) => String(v ?? '').trim().slice(0, n);
const long = (d: DrillKind) => (d === 'mail' ? 4000 : 600);

function detailOf(b: Partial<DrillInput>, n: number): Detail {
  return {
    model: s(b.model, n),
    vi: s(b.vi),
    explain: s(b.explain, 1000),
    corrected: s(b.corrected, n),
    natural: s(b.natural, n),
    comment: s(b.comment, 1000),
    issues: (Array.isArray(b.issues) ? b.issues : []).slice(0, 8).map((x: Issue) => ({ part: s(x?.part), fix: s(x?.fix), why: s(x?.why) })),
  };
}

export function logDrill(db: DB, b: DrillInput): number {
  if (!DRILLS.includes(b.drill)) throw new Error('Loại bài tập không hợp lệ.');
  if (!RESULTS.includes(b.result)) throw new Error('Kết quả không hợp lệ.');
  const n = long(b.drill);
  return Number(
    db
      .prepare('INSERT INTO drill_attempts (drill, grp, prompt, answer, result, detail) VALUES (?, ?, ?, ?, ?, ?)')
      .run(b.drill, s(b.grp, 80), s(b.prompt), s(b.answer, n), b.result, JSON.stringify(detailOf(b, n))).lastInsertRowid,
  );
}

/** A second look by AI replaces the local verdict of an answer already logged. */
export function regradeDrill(db: DB, id: number, g: { result: DrillResult } & Partial<DrillInput>) {
  const r = db.prepare('SELECT drill, detail FROM drill_attempts WHERE id = ?').get(id) as { drill: DrillKind; detail: string } | undefined;
  if (!r) throw new Error('Không tìm thấy lượt làm.');
  if (!RESULTS.includes(g.result)) throw new Error('Kết quả không hợp lệ.');
  const d = { ...JSON.parse(r.detail), corrected: g.corrected, natural: g.natural, comment: g.comment, issues: g.issues };
  db.prepare('UPDATE drill_attempts SET result = ?, detail = ? WHERE id = ?').run(g.result, JSON.stringify(detailOf(d, long(r.drill))), id);
}

export type DrillFilter = 'all' | 'wrong' | 'right';
export function drillHistory(db: DB, drill: string, filter: DrillFilter, offset = 0, limit = 30) {
  const byDrill = DRILLS.includes(drill as DrillKind) ? 'drill = @drill' : '1';
  const RIGHT = "result IN ('correct', 'acceptable')";
  const c = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(${RIGHT}), 0) r FROM drill_attempts WHERE ${byDrill}`).get({ drill }) as { n: number; r: number };
  const rows = db
    .prepare(
      `SELECT id, created_at at, drill, grp, prompt, answer, result, detail FROM drill_attempts
       WHERE ${byDrill} ${filter === 'wrong' ? `AND NOT ${RIGHT}` : filter === 'right' ? `AND ${RIGHT}` : ''}
       ORDER BY created_at DESC, id DESC LIMIT @limit OFFSET @offset`,
    )
    .all({ drill, limit, offset }) as (Omit<DrillAttempt, keyof Detail> & { detail: string })[];
  return {
    all: c.n,
    right: c.r,
    wrong: c.n - c.r,
    items: rows.map(({ detail, ...r }): DrillAttempt => ({ ...r, ...detailOf(JSON.parse(detail), long(r.drill)) })),
  };
}

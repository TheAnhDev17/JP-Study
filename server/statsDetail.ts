/** P4 stats page: per-day activity, due forecast, card maturity, retention, speaking / writing scores. */
import type { DayCount, StatsDetail } from '../shared/types';
import type { DB } from './db';
import { countOpen } from './mistakes';
import { getSettings, studyDay } from './study';

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');
/** Local calendar date of a study-day start. */
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function statsDetail(db: DB, now = new Date(), days = 119): StatsDetail {
  const h = getSettings(db).dayStartHour;
  const { start, end } = studyDay(now, h);
  const from = new Date(start.getTime() - (days - 1) * DAY);
  const bucket = new Map<string, DayCount>();
  for (let i = 0; i < days; i++) {
    const d = ymd(new Date(from.getTime() + i * DAY + 2 * 3_600_000)); // +2h: safe across DST-free local days
    bucket.set(d, { day: d, reviews: 0, again: 0, newWords: 0, speak: 0 });
  }
  const at = (iso: string) => bucket.get(ymd(studyDay(new Date(iso), h).start));
  const since = from.toISOString();
  for (const r of db.prepare('SELECT reviewed_at, rating FROM reviews WHERE reviewed_at >= ?').all(since) as { reviewed_at: string; rating: number }[]) {
    const b = at(r.reviewed_at);
    if (!b) continue;
    b.reviews++;
    if (r.rating === 1) b.again++;
  }
  for (const r of db.prepare('SELECT introduced_at FROM notes WHERE introduced_at >= ?').all(since) as { introduced_at: string }[]) {
    const b = at(r.introduced_at);
    if (b) b.newWords++;
  }
  for (const r of db.prepare('SELECT created_at FROM speech_attempts WHERE created_at >= ?').all(since) as { created_at: string }[]) {
    const b = at(r.created_at);
    if (b) b.speak++;
  }

  const tf = getSettings(db).practiceWrite ? '' : `AND type != 'write'`;
  const forecast: StatsDetail['forecast'] = [];
  const dues = db.prepare(`SELECT due FROM cards WHERE due < ? ${tf}`).all(new Date(end.getTime() + 13 * DAY).toISOString()) as { due: string }[];
  for (let i = 0; i < 14; i++) forecast.push({ day: ymd(new Date(start.getTime() + i * DAY + 2 * 3_600_000)), due: 0 });
  for (const d of dues) {
    const t = new Date(d.due).getTime();
    const i = t < end.getTime() ? 0 : Math.floor((t - end.getTime()) / DAY) + 1;
    if (i < 14) forecast[i].due++;
  }

  const cards = { new: 0, learning: 0, young: 0, mature: 0 };
  for (const c of db.prepare(`SELECT state, fsrs FROM cards WHERE 1 = 1 ${tf}`).all() as { state: number; fsrs: string }[]) {
    if (c.state === 0) cards.new++;
    else if (c.state === 1 || c.state === 3) cards.learning++;
    else if (((JSON.parse(c.fsrs) as { scheduled_days?: number }).scheduled_days ?? 0) >= 21) cards.mature++;
    else cards.young++;
  }

  const d30 = new Date(start.getTime() - 29 * DAY).toISOString();
  const ret = db.prepare('SELECT COUNT(*) n, SUM(rating > 1) ok FROM reviews WHERE state_before = 2 AND reviewed_at >= ?').get(d30) as { n: number; ok: number | null };
  const sp = db.prepare('SELECT COUNT(*) n, AVG(score) avg FROM speech_attempts WHERE created_at >= ?').get(d30) as { n: number; avg: number | null };
  const wr = db.prepare("SELECT COUNT(*) n, AVG(score) avg FROM write_attempts WHERE kind = 'write' AND created_at >= ?").get(d30) as { n: number; avg: number | null };
  const one = (sql: string) => (db.prepare(sql).get() as { n: number }).n;

  return {
    days: [...bucket.values()],
    forecast,
    cards,
    retention30: ret.n ? Math.round(((ret.ok ?? 0) / ret.n) * 100) : null,
    reviewsTotal: one('SELECT COUNT(*) n FROM reviews'),
    speakAvg30: sp.avg === null ? null : Math.round(sp.avg),
    speakCount30: sp.n,
    writeAvg30: wr.avg === null ? null : Math.round(wr.avg),
    writeCount30: wr.n,
    roleplays: one('SELECT COUNT(*) n FROM roleplays'),
    mistakesOpen: countOpen(db),
  };
}

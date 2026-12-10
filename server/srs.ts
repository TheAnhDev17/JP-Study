import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from 'ts-fsrs';

const scheduler = fsrs({ enable_fuzz: true, request_retention: 0.9 });

export { Rating, State };

export const newCard = (now: Date) => createEmptyCard(now);

export const serialize = (c: Card) => JSON.stringify(c);

export function deserialize(json: string): Card {
  const o = JSON.parse(json);
  return { ...o, due: new Date(o.due), last_review: o.last_review ? new Date(o.last_review) : undefined };
}

export function grade(card: Card, rating: Grade, now: Date): Card {
  return scheduler.next(card, now, rating).card;
}

/** Vietnamese interval label: "1 phút", "10 phút", "3 ngày", "2,5 tháng". */
export function intervalLabel(from: Date, to: Date): string {
  const min = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60_000));
  if (min < 60) return `${min} phút`;
  const h = min / 60;
  if (h < 24) return `${Math.round(h)} giờ`;
  const d = h / 24;
  if (d < 30) return `${Math.round(d)} ngày`;
  const mo = d / 30;
  if (mo < 12) return `${mo.toFixed(mo < 10 ? 1 : 0).replace('.', ',').replace(',0', '')} tháng`;
  return `${(d / 365).toFixed(1).replace('.', ',').replace(',0', '')} năm`;
}

export function previews(card: Card, now: Date): Record<1 | 2 | 3 | 4, string> {
  const out = {} as Record<1 | 2 | 3 | 4, string>;
  for (const r of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as Grade[]) {
    out[r as 1 | 2 | 3 | 4] = intervalLabel(now, scheduler.next(card, now, r).card.due);
  }
  return out;
}

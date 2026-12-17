import { useEffect, useState } from 'react';
import { api } from './api';

export interface GlossWant {
  word: string;
  reading?: string | null;
  en?: string | null;
}

/**
 * Short Vietnamese meanings by AI for words that have none (cached on the server, one request per 40 words).
 * `vi[word]` undefined = still asking; `failed` = AI unavailable → callers may fall back to English.
 */
export function useGloss(items: GlossWant[], delay = 150) {
  const [vi, setVi] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify(items.map((x) => [x.word, x.reading ?? '', x.en ?? '']));
  useEffect(() => {
    let live = true;
    setFailed(false);
    const all = (JSON.parse(key) as [string, string, string][]).map(([word, reading, en]) => ({ word, reading, en }));
    if (!all.length) return;
    // wait a little: the list may change at once (typing in a search box, AI fill starting)
    const timer = setTimeout(async () => {
      for (let i = 0; i < all.length && live; i += 40) {
        try {
          const r = await api.gloss(all.slice(i, i + 40));
          if (live) setVi((v) => ({ ...v, ...r }));
        } catch {
          if (live) setFailed(true);
          return;
        }
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      live = false;
    };
  }, [key, delay]);
  return { vi, failed };
}

export const GLOSS_WAIT = 'Đang dịch sang tiếng Việt…';
/** Text for one word: Vietnamese when known, a wait message, English only when AI is unavailable. */
export const glossText = (g: { vi: Record<string, string>; failed: boolean }, word: string, en?: string | null) =>
  g.vi[word] || (g.failed || g.vi[word] === '' ? (en ?? '—') : GLOSS_WAIT);

import { Loader2, Sparkles, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SentenceExplain as SE } from '../../shared/types';
import { api } from '../api';
import { usePrefs } from '../prefs';

/** Whole-sentence breakdown (AI, cached): translation, parts, grammar, politeness, alternatives. */
export function SentenceExplain({ text }: { text: string }) {
  const { speak } = usePrefs();
  const [data, setData] = useState<SE | null>(null);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const cached = await api.sentenceCached(text);
        const d = cached ?? (await api.sentence(text));
        if (alive) setData(d);
      } catch (e) {
        if (alive) setErr((e as Error).message);
      } finally {
        if (alive) setBusy(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [text]);

  if (busy)
    return (
      <div className="explain small muted row" style={{ gap: 6 }}>
        <Loader2 size={14} className="spin" /> AI đang phân tích câu… (5–15 giây)
      </div>
    );
  if (err) return <div className="err small">{err}</div>;
  if (!data) return null;
  return (
    <div className="explain small">
      <div className="label row" style={{ gap: 6, margin: 0 }}>
        <Sparkles size={13} /> Phân tích câu
      </div>
      <div>
        <b>{data.natural_vi}</b>
        {data.literal_vi && <div className="muted">Sát nghĩa: {data.literal_vi}</div>}
      </div>
      {data.parts.length > 0 && (
        <div className="parts">
          {data.parts.map((p, i) => (
            <span key={i} className="part" title={p.reading}>
              <span className="jp">{p.jp}</span> <span className="muted">{p.meaning}</span>
            </span>
          ))}
        </div>
      )}
      {data.grammar.map((g, i) => (
        <div key={i}>
          <span className="jp" style={{ fontWeight: 600 }}>{g.pattern}</span> — {g.explain}
        </div>
      ))}
      {data.politeness && <div><span className="muted">Mức lịch sự:</span> {data.politeness}</div>}
      {data.alternatives.map((a, i) => (
        <div key={i}>
          <span className="jp" style={{ fontSize: 15 }}>{a.jp}</span>
          <button className="btn icon ghost sm" onClick={() => speak(a.jp)} aria-label="Đọc cách nói khác">
            <Volume2 size={13} />
          </button>
          <div className="muted">
            {a.vi}
            {a.note ? ` — ${a.note}` : ''}
          </div>
        </div>
      ))}
    </div>
  );
}

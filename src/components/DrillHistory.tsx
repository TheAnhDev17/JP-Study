import { Loader2, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DrillAttempt, DrillKind, DrillResult } from '../../shared/types';
import { api } from '../api';
import { fill, QUIZ } from '../data/grammar';
import { NUANCE } from '../data/nuance';
import { TRANSFORM } from '../data/transform';
import { useGloss } from '../gloss';
import { usePrefs } from '../prefs';
import { DiffText } from './Diff';

const DRILL: Record<DrillKind, string> = {
  nuance: 'Chọn sắc thái',
  transform: 'Viết lại câu (ngữ pháp)',
  particle: 'Chọn trợ từ / thể',
  keigo: 'Kính ngữ: luyện nhanh',
  'keigo-rewrite': 'Kính ngữ: viết lại câu',
  mail: 'Viết mail',
};
const RESULT: Record<DrillResult, { label: string; cls: 'ok' | 'warn' | 'bad' }> = {
  correct: { label: 'Đúng', cls: 'ok' },
  acceptable: { label: 'Tạm được', cls: 'warn' },
  wrong: { label: 'Sai', cls: 'bad' },
  skip: { label: 'Bỏ qua', cls: 'bad' },
};
/** Meanings of the model answers: entries saved without one (older ones) still show it. */
const VI_OF = new Map<string, string>([
  ...TRANSFORM.map((q) => [q.answers[0], q.vi] as const),
  ...NUANCE.map((q) => [q.options[q.answer], q.vi] as const),
  ...QUIZ.map((q) => [fill(q.q, q.options[q.answer]), q.vi] as const),
]);
const viaAi = (r: DrillAttempt) => r.drill === 'keigo' || r.drill === 'keigo-rewrite';

type Filter = 'all' | 'wrong' | 'right';
const fmt = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

/** Every answered exercise of "Bài học": what I answered over the right answer, with the explanation. */
export function DrillHistory() {
  const [drill, setDrill] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [data, setData] = useState<{ all: number; right: number; wrong: number; items: DrillAttempt[] } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    setData(null);
    setErr('');
    api.drillHistory(drill, filter).then((r) => live && setData(r), (e: Error) => live && setErr(e.message));
    return () => {
      live = false;
    };
  }, [drill, filter]);
  const gloss = useGloss([...new Set((data?.items ?? []).filter(viaAi).map((r) => r.prompt.slice(0, 80)))].map((word) => ({ word })));
  const viOf = (r: DrillAttempt) => r.vi || VI_OF.get(r.model) || (viaAi(r) ? gloss.vi[r.prompt.slice(0, 80)] : '') || '';
  const count = { all: data?.all, wrong: data?.wrong, right: data?.right };
  const more = async () => {
    try {
      const r = await api.drillHistory(drill, filter, data!.items.length);
      setData((d) => d && { ...r, items: [...d.items, ...r.items] });
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <div className="stack">
      <div className="row">
        <div className="row" role="group" aria-label="Lọc kết quả">
          {(['all', 'wrong', 'right'] as const).map((f) => (
            <button key={f} className={`btn sm ${filter === f ? 'primary' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {{ all: 'Tất cả', wrong: 'Câu sai', right: 'Câu đúng' }[f]}
              {count[f] !== undefined && ` (${count[f]})`}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <select value={drill} onChange={(e) => setDrill(e.target.value)} aria-label="Dạng bài">
          <option value="">Mọi dạng bài</option>
          {(Object.keys(DRILL) as DrillKind[]).map((d) => (
            <option key={d} value={d}>{DRILL[d]}</option>
          ))}
        </select>
      </div>
      {err && <div className="err">{err}</div>}
      {!data && !err && <div className="card empty"><Loader2 size={18} className="spin" /></div>}
      {data && !data.items.length && <div className="card empty">Chưa có câu nào. Mỗi câu bạn làm ở Kính ngữ, Ngữ pháp và Viết mail sẽ được lưu ở đây.</div>}
      {data?.items.map((r) => <Card key={r.id} r={r} vi={viOf(r)} />)}
      {data && data.items.length < count[filter]! && (
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn" onClick={more}>Xem thêm</button>
        </div>
      )}
    </div>
  );
}

function Card({ r, vi }: { r: DrillAttempt; vi: string }) {
  const { speak } = usePrefs();
  const v = RESULT[r.result];
  const right = r.result === 'correct';
  const mail = r.drill === 'mail';
  const fix = r.corrected && r.corrected !== r.answer ? r.corrected : '';
  const target = right || !r.answer || mail ? '' : fix || r.model;
  const natural = r.natural && r.natural !== target && r.natural !== r.answer && r.natural !== r.model ? r.natural : '';
  const jp = (text: string) => <span className="jp" lang="ja" style={{ whiteSpace: 'pre-wrap' }}>{text}</span>;
  const say = (text: string) => (
    <button className="btn icon ghost sm" onClick={() => speak(text.replace(/[（(][^）)]*[）)]/g, ''))} aria-label={`Đọc: ${text.slice(0, 40)}`}>
      <Volume2 size={14} />
    </button>
  );
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div className="row small muted">
        <span>{fmt(r.at)} · {DRILL[r.drill]}{r.grp && ` · ${r.grp}`}</span>
        <span className="spacer" />
        <span className={`tag ${v.cls}`}>{v.label}</span>
      </div>
      <div style={{ fontSize: 16 }}>{r.prompt}</div>
      <div className={`review-item ${mail ? 'long' : ''}`}>
        <span className="k">{r.drill === 'nuance' || r.drill === 'particle' ? 'Bạn chọn' : 'Bạn viết'}</span>
        <span className="v">{!r.answer ? <span className="muted">(bỏ qua)</span> : target ? <DiffText from={r.answer} to={target} side="from" /> : jp(r.answer)}</span>
        <span>{r.answer && say(r.answer)}</span>
        {target && (
          <>
            <span className="k">{fix ? 'Sửa lại' : 'Đáp án'}</span>
            <span className="v"><DiffText from={r.answer} to={target} side="to" /></span>
            {say(target)}
          </>
        )}
        {natural && (
          <>
            <span className="k">Người Nhật hay nói</span>
            <span className="v">{jp(natural)}</span>
            {say(natural)}
          </>
        )}
        {r.model && r.model !== target && r.model !== r.answer && (
          <>
            <span className="k">{mail ? 'Bản viết lại' : 'Đáp án'}</span>
            <span className="v">{jp(r.model)}</span>
            {say(r.model)}
          </>
        )}
        {vi && (
          <>
            <span className="k">Nghĩa</span>
            <span style={{ gridColumn: 'span 2' }}>{vi}</span>
          </>
        )}
      </div>
      {r.comment && <div className="small">{r.comment}</div>}
      {r.issues.length > 0 && (
        <ul className="issues small">
          {r.issues.map((x, k) => (
            <li key={k}>
              <span className="jp del">{x.part}</span> → <span className="jp ins">{x.fix}</span> <span className="muted">{x.why}</span>
            </li>
          ))}
        </ul>
      )}
      {r.explain && <div className="small">{r.explain}</div>}
    </div>
  );
}

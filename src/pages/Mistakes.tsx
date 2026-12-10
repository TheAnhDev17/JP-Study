import { Check, CheckCheck, Loader2, RotateCcw, Trash2, Undo2, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Mistake, MistakeKind, WeakWord } from '../../shared/types';
import { api } from '../api';
import { SpeakCheck } from '../components/SpeakCheck';
import { usePrefs } from '../prefs';

type Tab = 'open' | 'done' | 'words';

const KIND: Record<MistakeKind, string> = {
  write: 'Viết câu',
  speak: 'Phát âm',
  roleplay: 'Đóng vai',
  keigo: 'Kính ngữ',
  mail: 'Mail',
  grammar: 'Ngữ pháp',
};

export function Mistakes({ refresh }: { refresh: () => void }) {
  const [tab, setTab] = useState<Tab>('open');
  const [kind, setKind] = useState<MistakeKind | ''>('');
  const [list, setList] = useState<Mistake[] | null>(null);
  const [open, setOpen] = useState(0);
  const [words, setWords] = useState<WeakWord[]>([]);

  const load = useCallback(() => {
    if (tab === 'words') api.weakWords().then(setWords).catch(() => {});
    else api.mistakes(tab, kind).then(setList).catch(() => setList([]));
    api.mistakes('open').then((l) => setOpen(l.length)).catch(() => {});
  }, [tab, kind]);
  useEffect(load, [load]);

  return (
    <div className="page stack">
      <h1 style={{ margin: 0 }}>Sổ lỗi</h1>
      <div className="small muted">
        Lỗi tự gom từ: thẻ viết câu, luyện nói, đóng vai, kính ngữ, ngữ pháp, mail. Gõ lại cách đúng để xoá khỏi danh sách; lặp lại lỗi cũ thì nó quay lại.
      </div>
      <div className="tabs" role="tablist">
        <button className="tab" role="tab" aria-selected={tab === 'open'} onClick={() => setTab('open')}>
          Cần sửa <span className="count">{open}</span>
        </button>
        <button className="tab" role="tab" aria-selected={tab === 'done'} onClick={() => setTab('done')}>
          Đã sửa
        </button>
        <button className="tab" role="tab" aria-selected={tab === 'words'} onClick={() => setTab('words')}>
          Từ hay quên
        </button>
      </div>
      {tab === 'words' ? (
        <WeakWords words={words} onRelearn={refresh} />
      ) : (
        <>
          <div className="row" style={{ gap: 6 }} role="group" aria-label="Lọc theo loại">
            {(['', 'write', 'speak', 'roleplay', 'keigo', 'grammar', 'mail'] as const).map((k) => (
              <button key={k} className={`btn sm ${kind === k ? 'primary' : ''}`} onClick={() => setKind(k)} aria-pressed={kind === k}>
                {k ? KIND[k] : 'Tất cả'}
              </button>
            ))}
          </div>
          {list && !list.length && (
            <div className="card empty">{tab === 'open' ? 'Không có lỗi nào cần sửa.' : 'Chưa sửa lỗi nào.'}</div>
          )}
          {!!list?.length && (
            <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
              {list.map((m) => (
                <Row key={m.id} m={m} onChange={load} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Row({ m, onChange }: { m: Mistake; onChange: () => void }) {
  const { speak } = usePrefs();
  const [practice, setPractice] = useState(false);
  const [answer, setAnswer] = useState('');
  const [res, setRes] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const done = !!m.resolved_at;

  const check = async () => {
    if (!answer.trim()) return;
    setBusy(true);
    try {
      const r = await api.practiceMistake(m.id, answer);
      setRes(r.ok);
      if (r.ok) setTimeout(onChange, 900);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="m-row">
      <div className="stack" style={{ gap: 4, minWidth: 0 }}>
        <div className="row small" style={{ gap: 8 }}>
          <span className="chip">{KIND[m.kind] ?? m.kind}</span>
          {m.count > 1 && <span className="chip" style={{ color: 'var(--again)' }}>lặp {m.count} lần</span>}
          <span className="muted jp" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }} title={m.context}>
            {m.context}
          </span>
        </div>
        {m.kind === 'speak' ? (
          <div className="m-fix">
            <span className="del">{m.wrong}</span> <span className="muted small">đọc là</span> <span className="ins">{m.fix}</span>
          </div>
        ) : practice && !done ? (
          <div className="m-fix">
            <span className="del">{m.wrong}</span> → <span className="muted">?</span>
          </div>
        ) : (
          <div className="m-fix">
            <span className="del">{m.wrong}</span> → <span className="ins">{m.fix}</span>
            <button className="btn icon ghost sm" onClick={() => speak(m.fix)} aria-label={`Đọc ${m.fix}`}>
              <Volume2 size={14} />
            </button>
          </div>
        )}
        {m.why && (!practice || res !== null) && <div className="small muted">{m.why}</div>}
        {practice && m.kind === 'speak' && <SpeakCheck text={m.context} />}
        {practice && m.kind !== 'speak' && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              void check();
            }}
          >
            <input type="text" lang="ja" className="jp" style={{ flex: 1, fontSize: 17 }} value={answer} onChange={(e) => (setAnswer(e.target.value), setRes(null))} placeholder="Gõ cách đúng…" aria-label="Gõ lại cách đúng" autoFocus />
            <button className="btn primary" disabled={busy || !answer.trim()}>
              {busy ? <Loader2 size={16} className="spin" /> : <CheckCheck size={16} />} Kiểm tra
            </button>
            {res === true && <span className="small" style={{ color: 'var(--good)' }}><Check size={14} style={{ verticalAlign: -2 }} /> Đúng — đã gỡ khỏi danh sách</span>}
            {res === false && (
              <span className="small" style={{ color: 'var(--again)' }}>
                Chưa đúng. Đáp án: <span className="jp">{m.fix}</span>
              </span>
            )}
          </form>
        )}
      </div>
      <div className="m-actions">
        {!done && !practice && (
          <button className="btn sm" onClick={() => setPractice(true)}>
            Luyện lại
          </button>
        )}
        {!done && (m.kind === 'speak' || practice) && (
          <button className="btn sm ghost" onClick={() => api.resolveMistake(m.id, true).then(onChange)}>
            <Check size={14} /> Đã ổn
          </button>
        )}
        {done && (
          <button className="btn sm ghost" onClick={() => api.resolveMistake(m.id, false).then(onChange)}>
            <Undo2 size={14} /> Mở lại
          </button>
        )}
        <button className="btn icon ghost sm" onClick={() => api.deleteMistake(m.id).then(onChange)} aria-label="Xoá lỗi này">
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

function WeakWords({ words, onRelearn }: { words: WeakWord[]; onRelearn: () => void }) {
  const [sent, setSent] = useState<Record<number, boolean>>({});
  if (!words.length) return <div className="card empty">Chưa có từ nào bị quên từ 2 lần trở lên.</div>;
  return (
    <table className="list">
      <thead>
        <tr>
          <th>Từ</th>
          <th>Đọc</th>
          <th>Nghĩa</th>
          <th>Số lần quên</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {words.map((w) => (
          <tr key={w.id}>
            <td className="w">{w.word}</td>
            <td className="jp">{w.reading}</td>
            <td>{w.meaning_vi}</td>
            <td style={{ fontVariantNumeric: 'tabular-nums' }}>{w.fails}</td>
            <td>
              <button
                className="btn sm"
                disabled={sent[w.id]}
                onClick={() =>
                  api.relearn(w.id).then(() => {
                    setSent((s) => ({ ...s, [w.id]: true }));
                    onRelearn();
                  })
                }
              >
                {sent[w.id] ? <Check size={14} /> : <RotateCcw size={14} />} {sent[w.id] ? 'Đã đưa vào Ôn tập' : 'Ôn lại ngay'}
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

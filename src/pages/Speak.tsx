import { ArrowRight, Check, Download, Loader2, Mic } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { SpeakItem, SpeechModelId, SpeechStatus } from '../../shared/types';
import { api } from '../api';
import { JpText } from '../components/JpText';
import { useLookup } from '../components/Lookup';
import { resetSpeechReady, SpeakCheck } from '../components/SpeakCheck';
import { usePrefs } from '../prefs';

/** Install whisper.cpp + a model (runs locally, nothing leaves the machine). */
function Setup({ st, onChange }: { st: SpeechStatus; onChange: (s: SpeechStatus) => void }) {
  const { update } = usePrefs();
  const [model, setModel] = useState<SpeechModelId>(st.model);
  const [err, setErr] = useState('');
  const job = st.job;
  const running = !!job && !job.done && !job.error;

  const install = async () => {
    setErr('');
    try {
      await update({ speechModel: model });
      onChange(await api.speechInstall(model));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="card stack">
      <h2 style={{ margin: 0 }}>Cài nhận giọng nói (một lần)</h2>
      <div className="small muted">
        Dùng whisper.cpp chạy ngay trên máy (CPU): giọng nói không gửi đi đâu. Tải bộ chạy (~9 MB) và một model:
      </div>
      <div className="stack" style={{ gap: 6 }}>
        {st.models.map((m) => (
          <label key={m.id} className="row" style={{ gap: 8 }}>
            <input type="radio" name="model" checked={model === m.id} onChange={() => setModel(m.id)} disabled={running} />
            <span>{m.label}</span>
            <span className="small muted">{m.mb} MB{m.installed ? ' · đã tải' : ''}</span>
          </label>
        ))}
      </div>
      {job && (
        <div className="small">
          {job.error ? (
            <div className="err">{job.error}</div>
          ) : (
            <>
              <div className="row">
                <span>{job.done ? 'Đã cài xong.' : job.step === 'binary' ? 'Đang tải bộ chạy whisper…' : `Đang tải model ${job.model}…`}</span>
                <span className="spacer" />
                {!!job.total && <span className="muted">{(job.received / 1e6).toFixed(0)} / {(job.total / 1e6).toFixed(0)} MB</span>}
              </div>
              <div className="progress"><div style={{ width: `${job.total ? (job.received / job.total) * 100 : 5}%` }} /></div>
            </>
          )}
        </div>
      )}
      {err && <div className="err small">{err}</div>}
      <div className="row">
        <button className="btn primary" onClick={install} disabled={running}>
          {running ? <Loader2 size={16} className="spin" /> : <Download size={16} />} {running ? 'Đang tải…' : 'Tải và cài'}
        </button>
      </div>
    </div>
  );
}

/** Shadowing session over sentences of learned words: listen → say it → see which words were off. */
export function Speak() {
  const { close } = useLookup();
  const [st, setSt] = useState<SpeechStatus | null>(null);
  const [items, setItems] = useState<SpeakItem[] | null>(null);
  const [i, setI] = useState(0);
  const [furi, setFuri] = useState(true);

  const loadStatus = useCallback(() => api.speechStatus().then(setSt), []);
  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  // poll while downloading
  useEffect(() => {
    if (!st?.job || st.job.done || st.job.error) return;
    const t = setInterval(() => void loadStatus(), 800);
    return () => clearInterval(t);
  }, [st, loadStatus]);

  useEffect(() => {
    if (st?.ready) {
      resetSpeechReady();
      api.speechQueue().then(setItems);
    }
  }, [st?.ready]);

  const next = useCallback(() => {
    close();
    setI((x) => x + 1);
  }, [close]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : document.body;
      if (el.closest('input,textarea,select,button,[role=button]')) return;
      if (e.key === 'Enter') next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next]);

  if (!st) return null;
  if (!st.ready)
    return (
      <div className="page stack">
        <h1>Luyện nói</h1>
        <Setup st={st} onChange={setSt} />
      </div>
    );
  if (!items) return null;
  if (!items.length)
    return (
      <div className="page stack">
        <h1>Luyện nói</h1>
        <div className="card empty">Học vài từ mới trước — câu ví dụ của từ đã học sẽ xuất hiện ở đây.</div>
      </div>
    );
  if (i >= items.length)
    return (
      <div className="page stack">
        <h1>Luyện nói</h1>
        <div className="card empty stack" style={{ alignItems: 'center' }}>
          <Check size={36} color="var(--good)" />
          <div>Xong {items.length} câu.</div>
          <button className="btn primary" onClick={() => api.speechQueue().then((x) => (setItems(x), setI(0)))}>
            <Mic size={16} /> Luyện tiếp
          </button>
        </div>
      </div>
    );

  const it = items[i];
  return (
    <div className="page stack">
      <div className="row">
        <h1 style={{ margin: 0 }}>Luyện nói</h1>
        <span className="chip">Shadowing</span>
        <span className="spacer" />
        <span className="muted small">
          {i + 1} / {items.length}
          {it.attempts ? ` · đã nói ${it.attempts} lần, tốt nhất ${it.best}` : ''}
        </span>
      </div>
      <div className="card stack">
        <div className="small muted">
          Từ: <span className="jp">{it.word}</span> — nghe mẫu, rồi bấm Ghi âm và đọc to cả câu.
        </div>
        <JpText text={it.jp} size="lg" furigana={furi} />
        {it.vi && <div className="vi">{it.vi}</div>}
        <div>
          <button className="btn sm ghost" onClick={() => setFuri((f) => !f)} aria-pressed={furi}>
            {furi ? 'Ẩn furigana' : 'Hiện furigana'}
          </button>
        </div>
        <SpeakCheck key={it.id} text={it.jp} sentenceId={it.id} autoFocus />
      </div>
      <div className="row">
        <span className="spacer" />
        <span className="small muted"><kbd>Enter</kbd></span>
        <button className="btn lg" onClick={next}>
          Câu tiếp <ArrowRight size={18} />
        </button>
      </div>
    </div>
  );
}

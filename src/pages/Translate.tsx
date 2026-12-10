import { ArrowRight, CheckCheck, Library, Lightbulb, Loader2, RefreshCw, Sparkles, Volume2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { TRANSLATE_TOPICS, type TranslateItem, type TranslateSource, type WriteGrade } from '../../shared/types';
import { api } from '../api';
import { Feedback } from '../components/Feedback';
import { JpText } from '../components/JpText';
import { useLookup } from '../components/Lookup';
import { usePrefs } from '../prefs';

type Level = 'short' | 'medium' | 'long';
const LEVEL: Record<Level, string> = { short: 'Ngắn', medium: 'Vừa', long: 'Dài' };

/** VN → JP: type the Japanese, get graded (exact / same reading locally, otherwise AI), see how a Japanese would say it. */
export function Translate() {
  const [source, setSource] = useState<TranslateSource>(() => (localStorage.getItem('tr-source') as TranslateSource) || 'learned');
  const [topic, setTopic] = useState<string>(TRANSLATE_TOPICS[0]);
  const [custom, setCustom] = useState('');
  const [level, setLevel] = useState<Level>(() => (localStorage.getItem('tr-level') as Level) || 'medium');
  const [items, setItems] = useState<TranslateItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [scores, setScores] = useState<number[]>([]);
  const [i, setI] = useState(0);

  const load = async (src = source) => {
    setErr('');
    setLoading(true);
    setScores([]);
    setI(0);
    try {
      setItems(
        src === 'ai' ? await api.translateAi(topic === 'custom' ? custom : topic, level) : await api.translateQueue(src),
      );
    } catch (e) {
      setErr((e as Error).message);
      setItems(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (source !== 'ai') void load(source);
    else setItems(null);
    localStorage.setItem('tr-source', source);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  const done = items && i >= items.length;
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;

  return (
    <div className="page stack">
      <div className="row">
        <h1 style={{ margin: 0 }}>Luyện dịch Việt → Nhật</h1>
        <span className="spacer" />
        {items && !done && (
          <span className="small muted">
            {i + 1} / {items.length}
            {avg !== null ? ` · điểm TB ${avg}` : ''}
          </span>
        )}
      </div>
      <div className="row" role="group" aria-label="Nguồn câu">
        <button className={`btn sm ${source === 'learned' ? 'primary' : ''}`} onClick={() => setSource('learned')} aria-pressed={source === 'learned'}>
          <CheckCheck size={14} /> Câu của từ đã học
        </button>
        <button className={`btn sm ${source === 'bank' ? 'primary' : ''}`} onClick={() => setSource('bank')} aria-pressed={source === 'bank'}>
          <Library size={14} /> Cả ngân hàng câu
        </button>
        <button className={`btn sm ${source === 'ai' ? 'primary' : ''}`} onClick={() => setSource('ai')} aria-pressed={source === 'ai'}>
          <Sparkles size={14} /> AI ra đề theo chủ đề
        </button>
      </div>

      {source === 'ai' && (!items || done) && (
        <div className="card stack" style={{ gap: 10 }}>
          <div className="row" style={{ gap: 6 }}>
            {TRANSLATE_TOPICS.map((t) => (
              <button key={t} className={`btn sm ${topic === t ? 'primary' : ''}`} onClick={() => setTopic(t)} aria-pressed={topic === t}>
                {t}
              </button>
            ))}
            <button className={`btn sm ${topic === 'custom' ? 'primary' : ''}`} onClick={() => setTopic('custom')} aria-pressed={topic === 'custom'}>
              Tự nhập…
            </button>
          </div>
          {topic === 'custom' && (
            <input type="text" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="VD: giải thích cho khách vì sao batch đêm qua chạy chậm" aria-label="Chủ đề tự nhập" />
          )}
          <div className="row">
            <span className="small muted">Độ dài câu</span>
            {(Object.keys(LEVEL) as Level[]).map((l) => (
              <label key={l} className="row small" style={{ gap: 4 }}>
                <input
                  type="radio"
                  name="level"
                  checked={level === l}
                  onChange={() => {
                    setLevel(l);
                    localStorage.setItem('tr-level', l);
                  }}
                />
                {LEVEL[l]}
              </label>
            ))}
            <span className="spacer" />
            <button className="btn primary" onClick={() => load('ai')} disabled={loading || (topic === 'custom' && !custom.trim())}>
              {loading ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />} {loading ? 'AI đang ra đề… (10–20 giây)' : 'Ra 6 câu'}
            </button>
          </div>
        </div>
      )}

      {err && <div className="err">{err}</div>}
      {loading && source !== 'ai' && <div className="card empty"><Loader2 size={18} className="spin" /></div>}
      {items && !items.length && (
        <div className="card empty">
          {source === 'learned' ? 'Chưa có câu nào của từ đã học (có bản dịch) — học vài từ hoặc chọn “Cả ngân hàng câu”.' : 'Không có câu nào có bản dịch.'}
        </div>
      )}
      {items && !done && items[i] && (
        <Exercise
          key={items[i].id}
          item={items[i]}
          onNext={(score) => {
            if (score !== null) setScores((s) => [...s, score]);
            setI((x) => x + 1);
          }}
        />
      )}
      {done && !!items?.length && (
        <div className="card empty stack" style={{ alignItems: 'center' }}>
          <div>
            Xong {items.length} câu{avg !== null ? ` — điểm trung bình ${avg}/100` : ''}. Lỗi đã vào <b>Sổ lỗi</b>.
          </div>
          {source !== 'ai' && (
            <button className="btn primary" onClick={() => load()}>
              <RefreshCw size={16} /> Làm 10 câu tiếp
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Exercise({ item, onNext }: { item: TranslateItem; onNext: (score: number | null) => void }) {
  const { speak } = usePrefs();
  const { close } = useLookup();
  const [answer, setAnswer] = useState('');
  const [hint, setHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<(WriteGrade & { model: string }) | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const revealed = !!res || gaveUp;

  useEffect(() => {
    ta.current?.focus();
  }, []);
  useEffect(() => {
    if (revealed) nextBtn.current?.focus();
  }, [revealed]);

  const check = async () => {
    if (!answer.trim() || busy || revealed) return;
    setBusy(true);
    setErr('');
    try {
      const r = await api.translateCheck(item.id, answer);
      setRes(r);
      speak(r.natural || r.model);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const giveUp = () => {
    setGaveUp(true);
    void api.translateGiveUp(item.id).catch(() => {});
    speak(item.jp);
  };
  const next = () => {
    close();
    onNext(res ? res.score : gaveUp ? 0 : null);
  };

  return (
    <div className="card stack">
      <div>
        <div className="label">
          Dịch sang tiếng Nhật{item.attempts ? ` · đã làm ${item.attempts} lần, tốt nhất ${item.best ?? 0}` : ''}
        </div>
        <div className="meaning" style={{ fontWeight: 500 }}>{item.vi}</div>
      </div>
      {item.hints.length > 0 &&
        (hint || revealed ? (
          <div className="row small" style={{ gap: 14 }}>
            {item.hints.map((h) => (
              <span key={h.jp}>
                <span className="jp" style={{ fontSize: 16 }}>{h.jp}</span>
                {h.reading && h.reading !== h.jp ? <span className="jp muted">（{h.reading}）</span> : null}
                {h.vi ? <span className="muted"> {h.vi}</span> : null}
              </span>
            ))}
          </div>
        ) : (
          <div>
            <button className="btn sm ghost" onClick={() => setHint(true)}>
              <Lightbulb size={14} /> Gợi ý từ khoá
            </button>
          </div>
        ))}
      <textarea
        ref={ta}
        lang="ja"
        className="answer jp"
        rows={2}
        value={answer}
        readOnly={revealed}
        onChange={(e) => setAnswer(e.target.value)}
        placeholder="Gõ câu tiếng Nhật… (Ctrl+Enter để chấm)"
        aria-label="Bản dịch tiếng Nhật"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (revealed) next();
            else void check();
          }
        }}
      />
      {!revealed && (
        <div className="row">
          <button className="btn primary" onClick={check} disabled={!answer.trim() || busy}>
            {busy ? <Loader2 size={16} className="spin" /> : <CheckCheck size={16} />} {busy ? 'Đang chấm… (5–10 giây)' : 'Chấm'}
          </button>
          <button className="btn ghost" onClick={giveUp} disabled={busy}>
            <X size={16} /> Chịu, xem đáp án
          </button>
          <span className="spacer" />
          <button className="btn ghost" onClick={() => onNext(null)} disabled={busy}>
            Bỏ qua
          </button>
        </div>
      )}
      {err && <div className="err small">{err}</div>}
      {res && (
        <Feedback
          verdict={res.verdict}
          score={res.score}
          comment={res.comment}
          corrected={res.exact ? undefined : res.corrected}
          natural={res.exact ? undefined : res.natural}
          issues={res.issues}
          answer={answer}
        />
      )}
      {revealed && (
        <>
          <div>
            <div className="label">Câu mẫu</div>
            <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
              <div style={{ flex: 1 }}>
                <JpText text={res?.model ?? item.jp} size="lg" />
              </div>
              <button className="btn icon ghost" onClick={() => speak(res?.model ?? item.jp)} aria-label="Đọc câu mẫu">
                <Volume2 size={18} />
              </button>
            </div>
          </div>
          <div className="row">
            <span className="spacer" />
            <button ref={nextBtn} className="btn primary lg" onClick={next}>
              Câu tiếp <ArrowRight size={18} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

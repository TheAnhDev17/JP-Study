import { CheckCheck, Lightbulb, Loader2, Volume2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CardView, WriteGrade } from '../../shared/types';
import { api } from '../api';
import { usePrefs } from '../prefs';
import { JpText } from './JpText';

const VERDICT: Record<WriteGrade['verdict'], { label: string; cls: string }> = {
  correct: { label: 'Đúng', cls: 'ok' },
  acceptable: { label: 'Tạm được', cls: 'warn' },
  wrong: { label: 'Chưa đúng', cls: 'bad' },
};

/** VN sentence → learner types the Japanese → exact match / same reading / AI grading. */
export function WriteCard({
  card,
  flipped,
  onReveal,
}: {
  card: CardView;
  flipped: boolean;
  /** show the answer; `suggested` = rating to pre-select */
  onReveal: (suggested: 1 | 2 | 3 | 4 | null) => void;
}) {
  const { speak } = usePrefs();
  const s = card.write!;
  const n = card.note;
  const [answer, setAnswer] = useState('');
  const [hint, setHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<WriteGrade | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ta.current?.focus();
  }, []);

  const check = async () => {
    if (!answer.trim() || busy) return;
    setBusy(true);
    setErr('');
    try {
      const r = await api.check(card.id, answer);
      setRes(r);
      onReveal(r.suggested);
      speak(s.jp);
      (document.activeElement as HTMLElement | null)?.blur();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <div>
        <div className="label">Dịch sang tiếng Nhật</div>
        <div className="meaning" style={{ fontWeight: 500 }}>{s.vi}</div>
      </div>
      <div className="row small">
        <span className="muted">Từ cần dùng: {n.meaning_vi || n.meaning_en}</span>
        {hint || flipped ? (
          <span className="jp" style={{ fontSize: 16 }}>
            {n.word}
            {n.reading ? `（${n.reading}）` : ''}
          </span>
        ) : (
          <button className="btn sm ghost" onClick={() => setHint(true)}>
            <Lightbulb size={14} /> Gợi ý từ
          </button>
        )}
      </div>
      <textarea
        ref={ta}
        lang="ja"
        className="answer jp"
        rows={2}
        placeholder="Gõ câu tiếng Nhật… (Ctrl+Enter để chấm)"
        value={answer}
        readOnly={flipped}
        onChange={(e) => setAnswer(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void check();
          }
        }}
        aria-label="Câu trả lời tiếng Nhật"
      />
      {!flipped && (
        <div className="row">
          <button className="btn primary" onClick={check} disabled={!answer.trim() || busy}>
            {busy ? <Loader2 size={16} className="spin" /> : <CheckCheck size={16} />} {busy ? 'Đang chấm… (5–10 giây)' : 'Chấm'}
          </button>
          <button className="btn ghost" onClick={() => onReveal(1)} disabled={busy}>
            <X size={16} /> Chịu, xem đáp án
          </button>
        </div>
      )}
      {err && <div className="err small">{err}</div>}

      {res && (
        <div className={`result ${VERDICT[res.verdict].cls}`}>
          <div className="row">
            <b>{VERDICT[res.verdict].label}</b>
            <span className="small">{res.score}/100</span>
            {!res.exact && !res.uses_target && <span className="chip">Chưa dùng từ {n.word}</span>}
          </div>
          <div className="small">{res.comment}</div>
          {!res.exact && res.corrected && res.corrected !== answer.trim() && (
            <div className="small">
              <span className="muted">Sửa lại: </span>
              <span className="jp" style={{ fontSize: 16 }}>{res.corrected}</span>
            </div>
          )}
          {res.issues.length > 0 && (
            <ul className="issues small">
              {res.issues.map((x, i) => (
                <li key={i}>
                  <span className="jp del">{x.part}</span> → <span className="jp ins">{x.fix}</span> <span className="muted">{x.why}</span>
                </li>
              ))}
            </ul>
          )}
          {!res.exact && res.natural && (
            <div className="small">
              <span className="muted">Tự nhiên hơn: </span>
              <span className="jp" style={{ fontSize: 16 }}>{res.natural}</span>
              <button className="btn icon ghost sm" onClick={() => speak(res.natural)} aria-label="Đọc câu tự nhiên">
                <Volume2 size={14} />
              </button>
            </div>
          )}
        </div>
      )}

      {flipped && (
        <div>
          <div className="label">Câu mẫu</div>
          <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
            <div style={{ flex: 1 }}>
              <JpText text={s.jp} size="lg" />
            </div>
            <button className="btn icon ghost" onClick={() => speak(s.jp)} aria-label="Đọc câu mẫu">
              <Volume2 size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

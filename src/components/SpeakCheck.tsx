import { Loader2, Mic, RotateCcw, Snail, Square, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SpeechResult } from '../../shared/types';
import { api } from '../api';
import { startRecording, type Recording } from '../audio';
import { usePrefs } from '../prefs';

let readyCache: Promise<boolean> | null = null;
export const speechReady = () => (readyCache ??= api.speechStatus().then((s) => s.ready, () => false));
export const resetSpeechReady = () => (readyCache = null);

const scoreCls = (s: number) => (s >= 85 ? 'ok' : s >= 60 ? 'warn' : 'bad');
const tokCls = (ok: number, kana: string) => (!kana ? '' : ok >= 0.8 ? 'sp-ok' : ok >= 0.4 ? 'sp-mid' : 'sp-bad');

/** Listen (normal / slow) → record → whisper → which words were heard right. */
export function SpeakCheck({ text, sentenceId, autoFocus = false }: { text: string; sentenceId?: number; autoFocus?: boolean }) {
  const { speak } = usePrefs();
  const [ready, setReady] = useState<boolean | null>(null);
  const [rec, setRec] = useState<Recording | null>(null);
  const [secs, setSecs] = useState(0);
  const [level, setLevel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<SpeechResult | null>(null);
  const [err, setErr] = useState('');
  const micBtn = useRef<HTMLButtonElement>(null);
  const recRef = useRef<Recording | null>(null);

  useEffect(() => {
    speechReady().then(setReady);
  }, []);
  useEffect(() => {
    if (autoFocus && ready) micBtn.current?.focus();
  }, [autoFocus, ready]);

  // timer + level meter while recording
  useEffect(() => {
    if (!rec) return;
    const t0 = Date.now();
    const id = setInterval(() => {
      setSecs(Math.floor((Date.now() - t0) / 1000));
      setLevel(rec.level());
    }, 100);
    return () => clearInterval(id);
  }, [rec]);

  const finish = async (r: Recording) => {
    if (recRef.current !== r) return; // already finished (manual stop vs time limit)
    recRef.current = null;
    setRec(null);
    setBusy(true);
    try {
      const wav = await r.stop();
      setRes(await api.speechCheck(wav, text, sentenceId));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async () => {
    if (busy) return;
    if (rec) return finish(rec);
    setErr('');
    setRes(null);
    speechSynthesis.cancel();
    try {
      const r = await startRecording(15_000);
      recRef.current = r;
      setRec(r);
      setSecs(0);
      void r.ended.then(() => finish(r)); // time limit reached
    } catch (e) {
      setErr(`Không mở được micro: ${(e as Error).message}. Kiểm tra Windows Settings › Privacy › Microphone.`);
    }
  };

  if (ready === false)
    return <div className="explain small muted">Chưa cài nhận giọng nói — vào mục “Luyện nói” để cài (chạy trên máy, không gửi giọng nói đi đâu).</div>;

  return (
    <div className="speak stack" style={{ gap: 10 }}>
      <div className="row">
        <button className="btn sm" onClick={() => speak(text)}><Volume2 size={14} /> Nghe mẫu</button>
        <button className="btn sm" onClick={() => speak(text, 0.65)}><Snail size={14} /> Nghe chậm</button>
        <button ref={micBtn} className={`btn ${rec ? 'rec' : 'primary'}`} onClick={toggle} disabled={busy || ready === null} aria-pressed={!!rec}>
          {busy ? <Loader2 size={16} className="spin" /> : rec ? <Square size={16} /> : <Mic size={16} />}
          {busy ? 'Đang nghe lại…' : rec ? `Dừng (${secs}s)` : res ? 'Nói lại' : 'Ghi âm'}
        </button>
        {rec && (
          <span className="meter" aria-hidden>
            <span style={{ width: `${Math.round(level * 100)}%` }} />
          </span>
        )}
        {res && !rec && !busy && (
          <button className="btn sm ghost" onClick={() => setRes(null)}><RotateCcw size={14} /> Xoá kết quả</button>
        )}
      </div>
      {err && <div className="err small">{err}</div>}
      {res && (
        <div className={`result ${scoreCls(res.score)}`}>
          <div className="row">
            <b>{res.score}/100</b>
            <span className="small muted">{res.score >= 85 ? 'Rõ, đúng câu' : res.score >= 60 ? 'Khá — xem các chữ tô vàng/đỏ' : 'Chưa rõ — nghe mẫu rồi nói lại'}</span>
            <span className="spacer" />
            <span className="small muted">{(res.ms / 1000).toFixed(1)}s</span>
          </div>
          <div className="jp sp-line" lang="ja">
            {res.tokens.map((t, i) => (
              <span key={i} className={tokCls(t.ok, t.kana)} title={t.kana ? `${t.kana} — nghe đúng ${Math.round(t.ok * 100)}%` : undefined}>
                {t.surface}
              </span>
            ))}
          </div>
          <div className="small">
            <span className="muted">Máy nghe được: </span>
            <span className="jp">{res.transcript || '(không nghe thấy gì)'}</span>
          </div>
        </div>
      )}
    </div>
  );
}

import { Loader2, Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { startRecording, type Recording } from '../audio';
import { speechReady } from './SpeakCheck';

/** Record → whisper (local) → text handed to the caller (who lets the learner edit before sending). */
export function MicInput({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [rec, setRec] = useState<Recording | null>(null);
  const [busy, setBusy] = useState(false);
  const [secs, setSecs] = useState(0);
  const [level, setLevel] = useState(0);
  const [err, setErr] = useState('');
  const recRef = useRef<Recording | null>(null);

  useEffect(() => {
    speechReady().then(setReady);
  }, []);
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
    if (recRef.current !== r) return;
    recRef.current = null;
    setRec(null);
    setBusy(true);
    try {
      const { text } = await api.transcribe(await r.stop());
      if (text) onText(text);
      else setErr('Không nghe thấy gì — nói to, gần micro hơn.');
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
    speechSynthesis.cancel();
    try {
      const r = await startRecording(30_000);
      recRef.current = r;
      setRec(r);
      setSecs(0);
      void r.ended.then(() => finish(r));
    } catch (e) {
      setErr(`Không mở được micro: ${(e as Error).message}`);
    }
  };

  if (!ready) return null;
  return (
    <>
      <button className={`btn ${rec ? 'rec' : ''}`} onClick={toggle} disabled={disabled || busy} aria-pressed={!!rec} title="Nói thay vì gõ (nhận giọng chạy trên máy)">
        {busy ? <Loader2 size={16} className="spin" /> : rec ? <Square size={16} /> : <Mic size={16} />}
        {busy ? 'Đang nghe…' : rec ? `Dừng (${secs}s)` : 'Nói'}
      </button>
      {rec && (
        <span className="meter" aria-hidden>
          <span style={{ width: `${Math.round(level * 100)}%` }} />
        </span>
      )}
      {err && <span className="small" style={{ color: 'var(--again)' }}>{err}</span>}
    </>
  );
}

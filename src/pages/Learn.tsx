import { ArrowRight, Check, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, type NoteFull } from '../api';
import { NoteBody, WordHead } from '../components/NoteDetail';
import { useLookup } from '../components/Lookup';
import { hasVi } from '../../shared/vi';
import type { Page } from '../App';

/** Today's new words, one at a time. "Đã nắm" creates the cards (recognize + cloze). */
export function Learn({ go, refresh }: { go: (p: Page) => void; refresh: () => void }) {
  const [notes, setNotes] = useState<NoteFull[] | null>(null);
  const [i, setI] = useState(0);
  const [done, setDone] = useState(0);
  const [err, setErr] = useState('');
  const { close } = useLookup();
  const [enriching, setEnriching] = useState<number | null>(null);
  const tried = useRef(new Set<number>());

  const enrich = async (id: number) => {
    setEnriching(id);
    try {
      const full = await api.enrich(id);
      setNotes((ns) => ns && ns.map((x) => (x.id === id ? full : x)));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setEnriching(null);
    }
  };

  // words without a Vietnamese meaning or any example sentence get filled by AI when shown
  useEffect(() => {
    const n = notes?.[i];
    if (!n || tried.current.has(n.id)) return;
    if (!hasVi(n.meaning_vi) || n.sentences.length === 0) {
      tried.current.add(n.id);
      void enrich(n.id);
    }
  }, [notes, i]);

  useEffect(() => {
    api.newNotes().then(setNotes, (e: Error) => setErr(e.message));
  }, []);

  const next = async () => {
    const n = notes![i];
    try {
      close();
      await api.introduce(n.id);
      api.clearTokens();
      setDone((d) => d + 1);
      setI((x) => x + 1);
      refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && notes && i < notes.length && !(e.target instanceof Element ? e.target : document.body).closest('input,select,textarea,button,[role=button]')) next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (err) return <div className="page err">{err}</div>;
  if (!notes) return null;
  if (!notes.length || i >= notes.length)
    return (
      <div className="page stack">
        <h1>Học từ mới</h1>
        <div className="card empty stack" style={{ alignItems: 'center' }}>
          <Check size={36} color="var(--good)" />
          <div>{done ? `Đã xem ${done} từ mới. Giờ luyện ngay để nhớ lâu.` : 'Hôm nay đã học đủ số từ mới.'}</div>
          <button className="btn lg primary" onClick={() => go('review')}>
            <RotateCcw size={18} /> Luyện ngay
          </button>
        </div>
      </div>
    );

  const n = notes[i];
  return (
    <div className="page stack">
      <div className="row">
        <h1 style={{ margin: 0 }}>Học từ mới</h1>
        <span className="spacer" />
        <span className="muted">{i + 1} / {notes.length}</span>
      </div>
      <div className="progress"><div style={{ width: `${(i / notes.length) * 100}%` }} /></div>
      <div className="card stack">
        <WordHead note={n} />
        <NoteBody note={n} sentences={n.sentences} onEnrich={() => enrich(n.id)} enriching={enriching === n.id} />
        <p className="small muted" style={{ margin: 0 }}>Bấm vào từ bất kỳ trong câu để tra; bôi đen một cụm để hỏi AI cụm đó.</p>
      </div>
      <div className="row">
        <span className="spacer" />
        <span className="small muted"><kbd>Enter</kbd></span>
        <button className="btn lg primary" onClick={next}>
          Đã nắm, tiếp <ArrowRight size={18} />
        </button>
      </div>
    </div>
  );
}

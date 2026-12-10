import { Loader2, Plus, Trash2, Wand2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

interface Ex {
  jp: string;
  vi: string;
  ai: boolean;
}

const EMPTY = { word: '', reading: '', han_viet: '', meaning_vi: '', meaning_en: '', usage: '' };

/** Add one word by hand; "AI điền" fills the fields + 3 example sentences, everything stays editable. */
export function AddWordDialog({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (word: string) => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [f, setF] = useState(EMPTY);
  const [ex, setEx] = useState<Ex[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (open) {
      setF(EMPTY);
      setEx([]);
      setErr('');
      dlg.current?.showModal();
    } else dlg.current?.close();
  }, [open]);

  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const fill = async () => {
    if (!f.word.trim()) return;
    setBusy(true);
    setErr('');
    try {
      const a = await api.autofill(f.word.trim());
      setF((x) => ({
        word: a.word || x.word,
        reading: x.reading || a.reading,
        han_viet: x.han_viet || a.han_viet,
        meaning_vi: x.meaning_vi || a.meaning_vi,
        meaning_en: x.meaning_en || a.meaning_en,
        usage: x.usage || a.usage,
      }));
      setEx((cur) => [...cur, ...a.examples.map((e) => ({ jp: e.jp, vi: e.vi, ai: true }))]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setErr('');
    try {
      await api.addFull({ ...f, examples: ex.filter((e) => e.jp.trim()) });
      api.clearTokens();
      onAdded(f.word);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <dialog ref={dlg} className="modal" onClose={onClose} aria-label="Thêm từ">
      <div className="modal-body">
        <div className="row">
          <h2 style={{ margin: 0 }}>Thêm từ vào bộ học</h2>
          <span className="spacer" />
          <button className="btn icon ghost" onClick={onClose} aria-label="Đóng"><X size={18} /></button>
        </div>
        <div className="form-grid">
          <label htmlFor="aw-word">Từ *</label>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input id="aw-word" type="text" lang="ja" className="jp" value={f.word} onChange={set('word')} style={{ flex: 1 }} autoFocus
              onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && fill()} />
            <button className="btn" onClick={fill} disabled={!f.word.trim() || busy}>
              {busy ? <Loader2 size={16} className="spin" /> : <Wand2 size={16} />} {busy ? 'Đang điền…' : 'AI điền'}
            </button>
          </div>
          <label htmlFor="aw-reading">Cách đọc</label>
          <input id="aw-reading" type="text" lang="ja" value={f.reading} onChange={set('reading')} />
          <label htmlFor="aw-hv">Hán Việt</label>
          <input id="aw-hv" type="text" value={f.han_viet} onChange={set('han_viet')} />
          <label htmlFor="aw-vi">Nghĩa (Việt)</label>
          <input id="aw-vi" type="text" value={f.meaning_vi} onChange={set('meaning_vi')} />
          <label htmlFor="aw-en">Nghĩa (Anh)</label>
          <input id="aw-en" type="text" value={f.meaning_en} onChange={set('meaning_en')} />
          <label htmlFor="aw-usage">Khi nào dùng</label>
          <textarea id="aw-usage" rows={2} value={f.usage} onChange={set('usage')} />
        </div>
        <div>
          <div className="row">
            <div className="label" style={{ margin: 0 }}>Câu ví dụ</div>
            <span className="spacer" />
            <button className="btn sm ghost" onClick={() => setEx((e) => [...e, { jp: '', vi: '', ai: false }])}><Plus size={14} /> Thêm câu</button>
          </div>
          {ex.map((e, i) => (
            <div key={i} className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', marginTop: 6 }}>
              <div className="stack" style={{ gap: 4, flex: 1 }}>
                <input type="text" lang="ja" className="jp" value={e.jp} aria-label={`Câu ví dụ ${i + 1}`}
                  onChange={(v) => setEx((xs) => xs.map((x, k) => (k === i ? { ...x, jp: v.target.value, ai: false } : x)))} />
                <input type="text" value={e.vi} aria-label={`Dịch câu ${i + 1}`} placeholder="Dịch tiếng Việt"
                  onChange={(v) => setEx((xs) => xs.map((x, k) => (k === i ? { ...x, vi: v.target.value } : x)))} />
              </div>
              {e.ai && <span className="chip ai">AI</span>}
              <button className="btn icon ghost" onClick={() => setEx((xs) => xs.filter((_, k) => k !== i))} aria-label={`Xoá câu ${i + 1}`}><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
        {err && <div className="err small">{err}</div>}
        <div className="row">
          <span className="small muted">Từ mới được đưa lên đầu hàng chờ học.</span>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>Huỷ</button>
          <button className="btn primary" onClick={save} disabled={!f.word.trim()}>Lưu</button>
        </div>
      </div>
    </dialog>
  );
}

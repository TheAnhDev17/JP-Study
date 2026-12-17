import { ArrowUpToLine, FileUp, Plus, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Note, SourceInfo } from '../../shared/types';
import { api, SOURCE_LABEL, type NoteFull } from '../api';
import { hasVi } from '../../shared/vi';
import { glossText, useGloss } from '../gloss';
import { AddWordDialog } from '../components/AddWordDialog';
import { ImportDialog } from '../components/ImportDialog';
import { NoteBody, WordHead } from '../components/NoteDetail';

type Row = Note & { sentence_count: number };

export function Bank({ refresh }: { refresh: () => void }) {
  const [q, setQ] = useState('');
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: Row[] }>({ total: 0, rows: [] });
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [detail, setDetail] = useState<NoteFull | null>(null);
  const [enriching, setEnriching] = useState(false);
  const enrich = async () => {
    if (!detail) return;
    setEnriching(true);
    try {
      setDetail(await api.enrich(detail.id));
    } finally {
      setEnriching(false);
    }
  };
  const dlg = useRef<HTMLDialogElement>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [msg, setMsg] = useState('');
  const gloss = useGloss(data.rows.filter((r) => !hasVi(r.meaning_vi)).map((r) => ({ word: r.word, reading: r.reading, en: r.meaning_en || r.meaning_vi })), 1000);
  const reload = () => {
    api.sources().then(setSources).catch(() => {});
    api.notes({ q, source, status, offset }).then(setData).catch(() => {});
    refresh();
  };

  useEffect(() => {
    api.sources().then(setSources).catch(() => {});
  }, []);
  useEffect(() => {
    const t = setTimeout(() => api.notes({ q, source, status, offset }).then(setData).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [q, source, status, offset]);
  useEffect(() => setOffset(0), [q, source, status]);

  const openNote = async (id: number) => {
    setDetail(await api.note(id));
    dlg.current?.showModal();
  };
  const prioritize = async () => {
    if (!detail) return;
    await api.want(detail.id);
    refresh();
    dlg.current?.close();
    api.notes({ q, source, status, offset }).then(setData);
  };

  return (
    <div className="page stack">
      <div className="row">
        <h1 style={{ margin: 0 }}>Ngân hàng từ</h1>
        <span className="spacer" />
        <button className="btn" onClick={() => setImporting(true)}><FileUp size={16} /> Nhập file</button>
        <button className="btn primary" onClick={() => setAdding(true)}><Plus size={16} /> Thêm từ</button>
      </div>
      {msg && <div className="card small row">{msg}<span className="spacer" /><button className="btn icon ghost sm" onClick={() => setMsg('')} aria-label="Đóng thông báo"><X size={14} /></button></div>}
      <AddWordDialog open={adding} onClose={() => setAdding(false)} onAdded={(w) => { setMsg(`Đã thêm 「${w}」 vào Cần học hôm nay.`); reload(); }} />
      <ImportDialog open={importing} onClose={() => setImporting(false)} onDone={(m) => { setMsg(m); reload(); }} />
      <div className="row">
        <label className="row" style={{ flex: 1, gap: 8, position: 'relative' }}>
          <Search size={16} style={{ position: 'absolute', left: 10 }} aria-hidden />
          <input type="search" placeholder="Tìm từ, cách đọc, nghĩa, Hán Việt…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, paddingLeft: 32 }} aria-label="Tìm kiếm" />
        </label>
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Bộ từ">
          <option value="">Tất cả bộ</option>
          {sources.map((s) => (
            <option key={s.source} value={s.source}>{SOURCE_LABEL[s.source] ?? s.source} ({s.total})</option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Trạng thái">
          <option value="">Mọi trạng thái</option>
          <option value="new">Chưa học</option>
          <option value="learned">Đã học</option>
        </select>
      </div>
      <div className="small muted">{data.total} từ</div>
      <table className="list">
        <thead>
          <tr><th>Từ</th><th>Đọc</th><th>Nghĩa</th><th>Câu</th><th>Trạng thái</th></tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.id} className="click" tabIndex={0} onClick={() => openNote(r.id)} onKeyDown={(e) => e.key === 'Enter' && openNote(r.id)}>
              <td className="w" lang="ja">{r.word}</td>
              <td className="jp">{r.reading}</td>
              <td>{hasVi(r.meaning_vi) ? r.meaning_vi : glossText(gloss, r.word, r.meaning_en || r.meaning_vi)}</td>
              <td className="muted">{r.sentence_count || ''}</td>
              <td>{r.introduced_at ? <span className="chip">Đã học</span> : <span className="muted small">Chưa học</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row">
        <button className="btn sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>Trước</button>
        <span className="small muted">{data.total ? `${offset + 1}–${Math.min(offset + 50, data.total)}` : '0'}</span>
        <button className="btn sm" disabled={offset + 50 >= data.total} onClick={() => setOffset(offset + 50)}>Sau</button>
      </div>

      <dialog ref={dlg} className="drawer" onClose={() => setDetail(null)} onClick={(e) => e.target === dlg.current && dlg.current?.close()}>
        {detail && (
          <div className="drawer-body">
            <div className="row">
              <span className="spacer" />
              <button className="btn sm" onClick={prioritize}><ArrowUpToLine size={14} /> {detail.introduced_at ? 'Ôn lại hôm nay' : 'Học hôm nay'}</button>
              <button className="btn icon ghost" onClick={() => dlg.current?.close()} aria-label="Đóng"><X size={18} /></button>
            </div>
            <WordHead note={detail} />
            <NoteBody note={detail} sentences={detail.sentences} onEnrich={enrich} enriching={enriching} />
          </div>
        )}
      </dialog>
    </div>
  );
}

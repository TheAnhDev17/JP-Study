import { FileUp, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ImportField, ImportPreview } from '../../shared/types';
import { api } from '../api';

const FIELDS: { v: ImportField | ''; label: string }[] = [
  { v: '', label: '— bỏ qua —' },
  { v: 'word', label: 'Từ *' },
  { v: 'reading', label: 'Cách đọc' },
  { v: 'han_viet', label: 'Hán Việt' },
  { v: 'meaning_vi', label: 'Nghĩa (Việt)' },
  { v: 'meaning_en', label: 'Nghĩa (Anh)' },
  { v: 'usage', label: 'Khi nào dùng' },
  { v: 'note', label: 'Ghi chú' },
  { v: 'example_jp', label: 'Câu ví dụ (Nhật)' },
  { v: 'example_vi', label: 'Dịch câu ví dụ' },
  { v: 'examples', label: 'Nhiều câu ví dụ (Nhật + (dịch))' },
];

/** Guess a field from a header cell. */
function guess(h: string): ImportField | '' {
  const s = h.toLowerCase();
  if (/^(no|stt|#)$/.test(s)) return '';
  if (/(語彙|単語|日本語|từ vựng|hán tự|^từ$|word|用語)/.test(s)) return 'word';
  if (/(読み|cách đọc|reading|よみ)/.test(s)) return 'reading';
  if (/(âm hán|hán việt)/.test(s)) return 'han_viet';
  if (/(ví dụ|例文|example)/.test(s)) return 'examples';
  if (/(english|英語|tiếng anh)/.test(s)) return 'meaning_en';
  if (/(nghĩa|意味|ベトナム語|meaning)/.test(s)) return 'meaning_vi';
  if (/(khi nào|usage)/.test(s)) return 'usage';
  if (/(note|備考|ghi chú)/.test(s)) return 'note';
  return '';
}

export function ImportDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [pv, setPv] = useState<ImportPreview | null>(null);
  const [sheet, setSheet] = useState('');
  const [header, setHeader] = useState(true);
  const [mapping, setMapping] = useState<Record<string, ImportField | ''>>({});
  const [tag, setTag] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (open) {
      setPv(null);
      setErr('');
      dlg.current?.showModal();
    } else dlg.current?.close();
  }, [open]);

  const sh = pv?.sheets.find((s) => s.name === sheet);
  useEffect(() => {
    if (!sh) return;
    const m: Record<string, ImportField | ''> = {};
    const used = new Set<string>();
    (sh.sample[0] ?? []).forEach((h, i) => {
      const g = header ? guess(h) : '';
      if (g && !used.has(g)) {
        m[i] = g;
        used.add(g);
      }
    });
    setMapping(m);
  }, [sheet, header, pv]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      const p = await api.importPreview(file);
      setPv(p);
      setSheet(p.sheets[0].name);
      setTag(file.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'import');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!pv) return;
    setBusy(true);
    setErr('');
    try {
      const r = await api.importCommit({ id: pv.id, sheet, header, mapping, tag });
      api.clearTokens();
      onDone(`Đã nhập ${r.rows} dòng: ${r.added} từ mới, ${r.merged} từ đã có (gộp), ${r.sentences} câu ví dụ — bộ “${r.tag}”.`);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const hasWord = Object.values(mapping).includes('word');
  return (
    <dialog ref={dlg} className="modal" onClose={onClose} aria-label="Nhập file">
      <div className="modal-body">
        <div className="row">
          <h2 style={{ margin: 0 }}>Nhập từ vựng từ Excel / CSV</h2>
          <span className="spacer" />
          <button className="btn icon ghost" onClick={onClose} aria-label="Đóng"><X size={18} /></button>
        </div>
        <input ref={fileInput} type="file" accept=".xlsx,.csv,.tsv,.txt" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => fileInput.current?.click()} disabled={busy}>
          {busy ? <Loader2 size={16} className="spin" /> : <FileUp size={16} />} Chọn file (.xlsx, .csv)
        </button>
        {pv && sh && (
          <>
            <div className="row small">
              <span className="muted">{pv.file}</span>
              {pv.sheets.length > 1 && (
                <select value={sheet} onChange={(e) => setSheet(e.target.value)} aria-label="Sheet">
                  {pv.sheets.map((s) => (
                    <option key={s.name} value={s.name}>{s.name} ({s.rows} dòng)</option>
                  ))}
                </select>
              )}
              <label className="row" style={{ gap: 6 }}>
                <input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> Dòng đầu là tiêu đề
              </label>
            </div>
            <div className="small muted">Chọn cột nào là gì (ít nhất cột “Từ”). Ô “Từ” dạng <span className="jp">洗い出す（あらいだす）- nghĩa</span> sẽ được tự tách.</div>
            <div className="map-table">
              <table>
                <thead>
                  <tr>
                    {Array.from({ length: sh.columns }, (_, i) => (
                      <th key={i}>
                        <select value={mapping[i] ?? ''} onChange={(e) => setMapping((m) => ({ ...m, [i]: e.target.value as ImportField | '' }))} aria-label={`Cột ${i + 1}`}>
                          {FIELDS.map((f) => (
                            <option key={f.v} value={f.v}>{f.label}</option>
                          ))}
                        </select>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sh.sample.map((r, ri) => (
                    <tr key={ri} style={header && ri === 0 ? { fontWeight: 700 } : undefined}>
                      {Array.from({ length: sh.columns }, (_, i) => (
                        <td key={i} title={r[i]}>{r[i]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="row small">
              Tên bộ (tag)
              <input type="text" value={tag} onChange={(e) => setTag(e.target.value)} style={{ width: 220 }} />
              <span className="muted">Từ đã có trong ngân hàng sẽ được gộp, không tạo trùng.</span>
            </label>
          </>
        )}
        {err && <div className="err small">{err}</div>}
        <div className="row">
          <span className="spacer" />
          <button className="btn" onClick={onClose}>Huỷ</button>
          <button className="btn primary" onClick={save} disabled={!pv || !hasWord || busy}>Nhập {sh ? `${sh.rows - (header ? 1 : 0)} dòng` : ''}</button>
        </div>
      </div>
    </dialog>
  );
}

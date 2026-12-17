import { BookmarkPlus, Loader2, ScanSearch } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MineWord } from '../../shared/types';
import { api } from '../api';
import { hasVi } from '../../shared/vi';
import { glossText, useGloss } from '../gloss';
import { JpText } from '../components/JpText';

const STATUS: Record<MineWord['status'], string> = { unknown: 'Chưa có', queued: 'Trong hàng chờ', learned: 'Đã học' };

/** Paste a ticket / mail / chat → pick the words you don't know → front of the learning queue. */
export function Mine({ refresh }: { refresh: () => void }) {
  const [text, setText] = useState('');
  const [res, setRes] = useState<{ sentences: string[]; words: MineWord[] } | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const lacking = useMemo(() => (res?.words ?? []).filter((w) => !hasVi(w.meaning) && (w.gloss || w.noteId)).map((w) => ({ word: w.base, reading: w.reading, en: w.gloss })), [res]);
  const gloss = useGloss(lacking);
  const meaning = (w: MineWord) => (hasVi(w.meaning) ? w.meaning : w.gloss || w.noteId ? glossText(gloss, w.base, w.gloss) : '—');

  const analyse = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const r = await api.mine(text);
      setRes(r);
      // pre-select: not in the bank, written with kanji or a katakana word of 3+ chars
      setSel(new Set(r.words.filter((w) => w.status === 'unknown' && (/\p{Script=Han}/u.test(w.base) || /^[\p{Script=Katakana}ー]{3,}$/u.test(w.base))).map((w) => w.base)));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (b: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(b)) n.delete(b);
      else n.add(b);
      return n;
    });

  const add = async () => {
    if (!res) return;
    const items = res.words.filter((w) => sel.has(w.base) && w.status !== 'learned').map((w) => ({ base: w.base, reading: w.reading, gloss: w.gloss, sentence: w.sentence }));
    try {
      const r = await api.mineAdd(items);
      api.clearTokens();
      setMsg(`Đã đưa ${r.added} từ lên đầu hàng chờ. Chúng được học dần theo số từ mới mỗi ngày; nghĩa tiếng Việt và câu ví dụ được AI bổ sung khi học tới.`);
      refresh();
      setRes(await api.mine(text));
      setSel(new Set());
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const counts = useMemo(() => {
    const c = { unknown: 0, queued: 0, learned: 0 };
    res?.words.forEach((w) => c[w.status]++);
    return c;
  }, [res]);

  return (
    <div className="page stack">
      <h1>Đào từ từ văn bản công việc</h1>
      <div className="card stack">
        <textarea
          className="paste jp"
          lang="ja"
          placeholder="Dán ticket Backlog, mail khách, tin nhắn chat… (chữ Nhật)"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Văn bản tiếng Nhật"
        />
        <div className="row">
          <span className="small muted">Tách từ ngay trên máy. Văn bản không gửi lên AI, chỉ gửi danh sách từ để dịch nghĩa.</span>
          <span className="spacer" />
          <button className="btn primary" onClick={analyse} disabled={!text.trim() || busy}>
            {busy ? <Loader2 size={16} className="spin" /> : <ScanSearch size={16} />} Phân tích
          </button>
        </div>
      </div>
      {err && <div className="err">{err}</div>}
      {msg && <div className="card small">{msg}</div>}

      {res && (
        <>
          <div className="card stack" style={{ gap: 4 }}>
            <div className="label">Văn bản (bấm từ để tra, bôi đen cụm để hỏi AI)</div>
            {res.sentences.slice(0, 60).map((s, i) => (
              <div key={i}>
                <JpText text={s} />
              </div>
            ))}
          </div>
          <div className="card stack">
            <div className="row">
              <h2 style={{ margin: 0 }}>Từ trong văn bản</h2>
              <span className="small muted">
                {counts.unknown} chưa có · {counts.queued} trong hàng chờ · {counts.learned} đã học
              </span>
              <span className="spacer" />
              <button className="btn sm" onClick={() => setSel(new Set())}>Bỏ chọn hết</button>
              <button className="btn primary" onClick={add} disabled={!sel.size}>
                <BookmarkPlus size={16} /> Thêm {sel.size} từ vào bộ học
              </button>
            </div>
            <div className="mine-list">
              {res.words.map((w) => (
                <label key={w.base} className={`mine-item ${w.status === 'learned' ? 'dim' : ''}`}>
                  <input type="checkbox" checked={sel.has(w.base)} disabled={w.status === 'learned'} onChange={() => toggle(w.base)} />
                  <span className="stack" style={{ gap: 0, minWidth: 0 }}>
                    <span>
                      <span className="w">{w.base}</span> {w.reading && <span className="small muted jp">{w.reading}</span>}
                      {w.count > 1 && <span className="small muted"> ×{w.count}</span>}
                    </span>
                    <span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={meaning(w)}>
                      {meaning(w)}
                    </span>
                    <span className="small">{STATUS[w.status]}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

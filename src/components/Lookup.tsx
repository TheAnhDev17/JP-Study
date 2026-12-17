import { BookmarkPlus, Check, Loader2, Sparkles, Volume2, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Explain, LookupResult } from '../../shared/types';
import { api } from '../api';
import { hasVi } from '../../shared/vi';
import { GLOSS_WAIT, glossText, useGloss } from '../gloss';
import { usePrefs } from '../prefs';

export interface LookupTarget {
  text: string; // surface or selected phrase
  base: string;
  reading: string | null;
  sentence: string;
  rect: DOMRect;
  key: string; // identifies the clicked token (for highlight)
}

const Ctx = createContext<{ open: (t: LookupTarget) => void; close: () => void; current: string | null }>({ open: () => {}, close: () => {}, current: null });
export const useLookup = () => useContext(Ctx);

export function LookupProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<LookupTarget | null>(null);
  const open = useCallback((t: LookupTarget) => setTarget(t), []);
  const close = useCallback(() => setTarget(null), []);
  return (
    <Ctx.Provider value={{ open, close, current: target?.key ?? null }}>
      {children}
      {target && <LookupPopover key={target.key + target.text} t={target} onClose={() => setTarget(null)} />}
    </Ctx.Provider>
  );
}

function LookupPopover({ t, onClose }: { t: LookupTarget; onClose: () => void }) {
  const { speak } = usePrefs();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: t.rect.bottom + 8, left: t.rect.left });
  const [data, setData] = useState<LookupResult | null>(null);
  const [ai, setAi] = useState<Explain | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [added, setAdded] = useState(false);

  useEffect(() => {
    api.lookup(t.text, t.base, t.sentence).then((d) => {
      setData(d);
      if (d.ai) setAi(d.ai);
    }, (e: Error) => setErr(e.message));
  }, [t]);

  const bank = data?.bank ?? null;
  const dictEn = data?.dict[0]?.gloss ?? '';
  const word = bank?.word || t.base || t.text;
  const bankVi = hasVi(bank?.meaning_vi);
  const askGloss = !!data && !bankVi && !data.ai && word.length <= 40;
  const gloss = useGloss(askGloss ? [{ word, reading: bank?.reading || data.dict.find((d) => d.word === word)?.reading, en: bank?.meaning_vi || bank?.meaning_en || dictEn }] : []);
  const short = askGloss ? glossText(gloss, word, bank?.meaning_en || bank?.meaning_vi || dictEn || null) : '';

  // keep inside the viewport
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = el.offsetHeight;
    const w = el.offsetWidth;
    let top = t.rect.bottom + 8;
    if (top + h > window.innerHeight - 8) top = Math.max(8, t.rect.top - h - 8);
    const left = Math.min(Math.max(8, t.rect.left), window.innerWidth - w - 8);
    setPos({ top, left });
  }, [t, data, ai, busy, err, short]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.tok')) onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [onClose]);

  const askAi = async () => {
    setBusy(true);
    setErr('');
    try {
      setAi(await api.explain(t.text, t.sentence));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    const saved = ai?.base || t.base || t.text;
    try {
      if (bank) await api.want(bank.id);
      else
        await api.addNote({
          want: true,
          word: saved,
          // t.reading is the one of the form in the sentence (基づい), not of the dictionary form
          reading: ai?.reading || (t.text === saved ? t.reading : data?.dict.find((d) => d.word === saved)?.reading) || '',
          han_viet: ai?.han_viet || '',
          meaning_vi: ai?.meaning_vi || gloss.vi[word] || '', // empty → the server asks AI
          meaning_en: dictEn,
          sentence: t.sentence,
          ai: false,
        });
      api.clearTokens();
      setAdded(true);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const head = ai?.base || bank?.word || t.base || t.text;
  const reading = bank?.reading || ai?.reading || t.reading;
  const hanViet = bank?.han_viet || ai?.han_viet;

  return (
    <div className="pop" ref={ref} style={pos} role="dialog" aria-label={`Tra từ ${t.text}`}>
      <div className="head">
        <span className="w">{head}</span>
        {reading && reading !== head && <span className="reading">{reading}</span>}
        <span className="spacer" />
        <button className="btn icon ghost" onClick={() => speak(reading || head)} aria-label="Phát âm" title="Phát âm">
          <Volume2 size={18} />
        </button>
        <button className="btn icon ghost" onClick={onClose} aria-label="Đóng" title="Đóng (Esc)">
          <X size={18} />
        </button>
      </div>
      {head !== t.text && <div className="small muted jp">Trong câu: {t.text}</div>}
      {hanViet && <div className="small">Hán Việt: <b>{hanViet}</b></div>}

      {bank && (
        <section>
          <div className="label">Ngân hàng của bạn</div>
          {bankVi && <div>{bank.meaning_vi}</div>}
          {bank.usage && <div className="small muted">{bank.usage}</div>}
        </section>
      )}
      {askGloss && !ai && (
        <section aria-live="polite">
          <div className="label">Nghĩa</div>
          <div className={short === GLOSS_WAIT ? 'small muted' : undefined}>{short}</div>
          {gloss.failed && <div className="small muted">Chưa gọi được AI để dịch{short !== '—' ? ', tạm hiện nghĩa tiếng Anh' : ''}.</div>}
        </section>
      )}

      <section>
        {ai ? (
          <div className="stack" style={{ gap: 8 }}>
            <div className="label row" style={{ gap: 6 }}>
              <Sparkles size={14} /> AI giải thích
            </div>
            <div className="meaning" style={{ fontSize: 16 }}>{ai.meaning_vi}</div>
            <div className="small">{ai.explanation}</div>
            {ai.example_jp && (
              <div className="small">
                <span className="jp" style={{ fontSize: 15 }}>{ai.example_jp}</span>{' '}
                <button className="btn icon ghost sm" onClick={() => speak(ai.example_jp)} aria-label="Đọc câu ví dụ">
                  <Volume2 size={14} />
                </button>
                <div className="muted">{ai.example_vi}</div>
              </div>
            )}
          </div>
        ) : (
          <button className="btn sm" onClick={askAi} disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
            {busy ? 'Đang hỏi AI… (5–10 giây)' : 'Giải thích theo ngữ cảnh (AI)'}
          </button>
        )}
      </section>
      {err && <div className="err small" style={{ marginTop: 10 }}>{err}</div>}

      <section className="row">
        {added ? (
          <span className="small row" style={{ gap: 6, color: 'var(--good)' }}>
            <Check size={14} /> {bank?.introduced_at ? 'Đã thêm vào ôn hôm nay' : 'Đã thêm vào Cần học hôm nay'}
          </span>
        ) : (
          <>
            {bank?.introduced_at && <span className="small muted">Đã học</span>}
            <button className="btn sm primary" onClick={add} disabled={!data}>
              <BookmarkPlus size={14} /> {bank?.introduced_at ? 'Ôn lại hôm nay' : 'Học hôm nay'}
            </button>
          </>
        )}
      </section>
    </div>
  );
}

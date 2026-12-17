import { BookmarkPlus, Check, Loader2, Sparkles, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Explain, LookupResult, Token } from '../../shared/types';
import { api } from '../api';
import { hasVi } from '../../shared/vi';
import { GLOSS_WAIT, glossText, useGloss } from '../gloss';
import { JpText } from '../components/JpText';
import { SentenceExplain } from '../components/SentenceExplain';
import { usePrefs } from '../prefs';

/**
 * Lookup-anywhere window (global hotkey): the copied text with clickable words.
 * A single word gets its entry with a short Vietnamese meaning; more on "Giải thích sâu".
 */
export function Quick({ text }: { text: string }) {
  const { speak } = usePrefs();
  const [single, setSingle] = useState<Token | null>(null);
  const [look, setLook] = useState<LookupResult | null>(null);
  const [ai, setAi] = useState<Explain | null>(null);
  const [deep, setDeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [err, setErr] = useState('');

  const isSentence = text.length > 12 || /[。！？\n]/.test(text);

  useEffect(() => {
    setSingle(null);
    setLook(null);
    setAi(null);
    setDeep(false);
    setAdded(false);
    if (!text || isSentence) return;
    api.tokenize(text).then(async (toks) => {
      const words = toks.filter((t) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(t.surface));
      const t = words.length === 1 ? words[0] : null;
      const base = t?.base ?? text;
      setSingle(t);
      const l = await api.lookup(text, base, '');
      setLook(l);
      if (l.ai) setAi(l.ai);
    }, (e: Error) => setErr(e.message));
  }, [text, isSentence]);

  const word = look?.bank?.word || single?.base || text;
  const dictEn = look?.dict[0]?.gloss ?? '';
  const bankVi = hasVi(look?.bank?.meaning_vi);
  const askGloss = !!look && !bankVi && !look.ai;
  const gloss = useGloss(askGloss ? [{ word, reading: look.bank?.reading || look.dict.find((d) => d.word === word)?.reading, en: look.bank?.meaning_vi || look.bank?.meaning_en || dictEn }] : []);
  const short = askGloss ? glossText(gloss, word, look.bank?.meaning_en || look.bank?.meaning_vi || dictEn || null) : '';

  const explainWord = async () => {
    setBusy(true);
    setErr('');
    try {
      setAi(await api.explain(text, ''));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const addWord = async () => {
    try {
      if (look?.bank) await api.want(look.bank.id);
      else
        await api.addNote({
          want: true,
          word: ai?.base || single?.base || text,
          reading: ai?.reading || single?.reading || look?.dict[0]?.reading || '',
          han_viet: ai?.han_viet || '',
          meaning_vi: ai?.meaning_vi || gloss.vi[word] || '',
          meaning_en: dictEn,
        });
      setAdded(true);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (!text) return <div className="quick muted">Copy chữ Nhật (Ctrl+C) rồi bấm phím tắt để tra.</div>;

  return (
    <div className="quick stack">
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <div style={{ flex: 1 }}>
          <JpText text={text.slice(0, 600)} size={isSentence ? 'md' : 'lg'} furigana />
        </div>
        <button className="btn icon ghost" onClick={() => speak(text)} aria-label="Đọc">
          <Volume2 size={18} />
        </button>
      </div>

      {!isSentence && look && (
        <div className="stack" style={{ gap: 6 }}>
          {look.bank && (
            <div>
              <div className="label">Ngân hàng của bạn</div>
              <div>{bankVi && <b>{look.bank.meaning_vi}</b>} {look.bank.reading && <span className="muted jp">{look.bank.reading}</span>}</div>
            </div>
          )}
          {askGloss && !ai && (
            <div aria-live="polite">
              <div className="label">Nghĩa</div>
              <div className={short === GLOSS_WAIT ? 'small muted' : undefined}>{short}</div>
              {gloss.failed && <div className="small muted">Chưa gọi được AI để dịch.</div>}
            </div>
          )}
          {ai && (
            <div className="explain small">
              <b>{ai.meaning_vi}</b>
              {ai.han_viet && <span className="muted">Hán Việt: {ai.han_viet}</span>}
              <div>{ai.explanation}</div>
              {ai.example_jp && (
                <div>
                  <span className="jp">{ai.example_jp}</span>
                  <div className="muted">{ai.example_vi}</div>
                </div>
              )}
            </div>
          )}
          <div className="row">
            {!ai && (
              <button className="btn sm" onClick={explainWord} disabled={busy}>
                {busy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} {busy ? 'Đang hỏi AI…' : 'Giải thích sâu (AI)'}
              </button>
            )}
            {added ? (
              <span className="small row" style={{ gap: 6, color: 'var(--good)' }}><Check size={14} /> {look.bank?.introduced_at ? 'Đã thêm vào ôn hôm nay' : 'Đã thêm vào Cần học hôm nay'}</span>
            ) : (
              <button className="btn sm primary" onClick={addWord}>
                <BookmarkPlus size={14} /> {look.bank?.introduced_at ? 'Ôn lại hôm nay' : 'Học hôm nay'}
              </button>
            )}
          </div>
        </div>
      )}

      {isSentence && (
        <div>
          {deep ? (
            <SentenceExplain text={text.slice(0, 300)} />
          ) : (
            <button className="btn sm" onClick={() => setDeep(true)}>
              <Sparkles size={14} /> Giải thích sâu cả câu (AI)
            </button>
          )}
          <div className="small muted" style={{ marginTop: 6 }}>Bấm từng từ để tra nghĩa.</div>
        </div>
      )}
      {err && <div className="err small">{err}</div>}
    </div>
  );
}

import { Check, Eye, Languages, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CardView, Stats } from '../../shared/types';
import { api } from '../api';
import { JpText } from '../components/JpText';
import { useLookup } from '../components/Lookup';
import { NoteBody, WordHead } from '../components/NoteDetail';
import { WriteCard } from '../components/WriteCard';
import { usePrefs } from '../prefs';
import type { Page } from '../App';

const toHira = (s: string) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const norm = (s: string) => toHira(s.normalize('NFKC').replace(/[\s。、，,．.！!？?「」『』（）()・…〜~：:；;"'“”‘’]/gu, ''));

type ClozeResult = { verdict: 'exact' | 'base' | 'wrong' | 'empty'; answer: string; hidden: string };

/** Typed answer for the blank: the hidden text itself, its reading, or the dictionary form of the word. */
async function checkCloze(card: CardView, answer: string): Promise<ClozeResult> {
  const c = card.cloze!;
  const hidden = c.jp.slice(c.span.start, c.span.end);
  const a = norm(answer);
  if (!a) return { verdict: 'empty', answer, hidden };
  const toks = await api.tokenize(c.jp);
  const hiddenKana = toks
    .filter((t) => t.start < c.span.end && t.end > c.span.start)
    .map((t) => t.reading ?? t.surface)
    .join('');
  if ([hidden, hiddenKana].some((x) => norm(x) === a)) return { verdict: 'exact', answer, hidden };
  if ([card.note.word, card.note.reading ?? ''].some((x) => x && norm(x) === a)) return { verdict: 'base', answer, hidden };
  return { verdict: 'wrong', answer, hidden };
}

const GRADES = [
  { r: 1, label: 'Quên' },
  { r: 2, label: 'Khó' },
  { r: 3, label: 'Nhớ' },
  { r: 4, label: 'Dễ' },
] as const;

export function Review({ go, refresh }: { go: (p: Page) => void; refresh: () => void }) {
  const { speak } = usePrefs();
  const { close } = useLookup();
  const [card, setCard] = useState<CardView | null | undefined>(undefined);
  const [stats, setStats] = useState<Stats | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [furi, setFuri] = useState(false);
  const [suggested, setSuggested] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const [err, setErr] = useState('');
  const [answer, setAnswer] = useState('');
  const [cres, setCres] = useState<ClozeResult | null>(null);
  const ans = useRef<HTMLInputElement>(null);

  const load = useCallback(async (avoid: number | null) => {
    try {
      close();
      const r = await api.next(avoid);
      setCard(r.card);
      setStats(r.stats);
      setFlipped(false);
      setFuri(false);
      setSuggested(null);
      setAnswer('');
      setCres(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [close]);

  useEffect(() => {
    void load(null);
  }, [load]);

  useEffect(() => {
    if (card?.cloze && !flipped) ans.current?.focus();
  }, [card, flipped]);

  /** Cloze: check what was typed, then show the answer with a suggested rating. */
  const submitCloze = async () => {
    if (!card?.cloze || flipped) return;
    const r = await checkCloze(card, answer);
    setCres(r);
    setSuggested(r.verdict === 'exact' ? 3 : r.verdict === 'base' ? 3 : r.verdict === 'wrong' ? 1 : null);
    ans.current?.blur();
    flip();
  };

  const flip = useCallback(() => {
    if (!card || flipped || card.write) return; // writing cards flip via Chấm / Xem đáp án
    setFlipped(true);
    speak(card.cloze ? card.cloze.jp : card.note.reading || card.note.word);
  }, [card, flipped, speak]);

  const grade = useCallback(
    async (r: number) => {
      if (!card || !flipped) return;
      try {
        await api.grade(card.id, r);
        setCount((c) => c + 1);
        api.clearTokens();
        refresh();
        await load(card.note.id);
      } catch (e) {
        setErr((e as Error).message);
      }
    },
    [card, flipped, load, refresh],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target instanceof Element ? e.target : document.body).closest('input,select,textarea,.pop')) return;
      if (e.key === ' ' || e.key === 'Enter') {
        if ((e.target instanceof Element ? e.target : document.body).closest('button,[role=button]')) return;
        e.preventDefault();
        flip();
      } else if (['1', '2', '3', '4'].includes(e.key)) void grade(Number(e.key));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flip, grade]);

  if (err) return <div className="page err">{err}</div>;
  if (card === undefined) return null;
  if (card === null) {
    const next = stats?.nextDue ? new Date(stats.nextDue) : null;
    return (
      <div className="page stack">
        <h1>Ôn tập</h1>
        <div className="card empty stack" style={{ alignItems: 'center' }}>
          <Check size={36} color="var(--good)" />
          <div>{count ? `Xong ${count} thẻ.` : 'Không có thẻ nào đến hạn.'}</div>
          {next && <div className="small">Thẻ tiếp theo: {next.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</div>}
          <div className="row">
            {!!stats?.newRemaining && (
              <button className="btn primary" onClick={() => go('learn')}>Học từ mới ({stats.newRemaining})</button>
            )}
            <button className="btn" onClick={() => go('today')}>Về trang Hôm nay</button>
          </div>
        </div>
      </div>
    );
  }

  const n = card.note;
  return (
    <div className="page stack">
      <div className="row">
        <h1 style={{ margin: 0 }}>Ôn tập</h1>
        <span className="chip">{card.write ? 'Viết câu' : card.cloze ? 'Điền từ vào câu' : 'Nhìn từ → nhớ nghĩa'}</span>
        {card.ahead && <span className="chip">Ôn sớm (thẻ đang học)</span>}
        <span className="spacer" />
        <span className="muted small">Còn {stats?.dueNow ?? 0} thẻ {stats?.dueRepeat ? ` (${stats.dueRepeat} nhắc lại)` : ''} · hôm nay đã ôn {stats?.reviewsToday ?? 0} lượt</span>
      </div>

      <div className="card flash">
        {card.write ? (
          <WriteCard
            key={card.id}
            card={card}
            flipped={flipped}
            onReveal={(sug) => {
              setSuggested(sug);
              setFlipped(true);
            }}
          />
        ) : card.cloze ? (
          <div className="stack">
            <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
              <div style={{ flex: 1 }}>
                <JpText
                  size="lg"
                  text={card.cloze.jp}
                  mask={flipped ? null : card.cloze.span}
                  highlight={flipped ? card.cloze.span : null}
                  furigana={flipped || furi ? undefined : false}
                />
              </div>
              {flipped && (
                <button className="btn icon ghost" onClick={() => speak(card.cloze!.jp)} aria-label="Đọc câu">
                  <Volume2 size={18} />
                </button>
              )}
            </div>
            {card.cloze.vi && <div className="vi">{card.cloze.vi}</div>}
            {!flipped && <div className="small muted">Gợi ý nghĩa: {n.meaning_vi || n.meaning_en}</div>}
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                void submitCloze();
              }}
            >
              <input
                ref={ans}
                type="text"
                lang="ja"
                className="jp"
                style={{ flex: 1, fontSize: 20, height: 44 }}
                value={flipped ? cres?.answer ?? answer : answer}
                readOnly={flipped}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Gõ từ còn thiếu (kanji hoặc hiragana) rồi Enter — bỏ trống nếu chỉ muốn nhớ trong đầu"
                aria-label="Từ điền vào chỗ trống"
              />
            </form>
            {flipped && cres && cres.verdict !== 'empty' && (
              <div className={`result ${cres.verdict === 'wrong' ? 'bad' : 'ok'}`}>
                <div className="row">
                  <b>{cres.verdict === 'exact' ? 'Đúng' : cres.verdict === 'base' ? 'Đúng từ — nhưng trong câu cần chia' : 'Chưa đúng'}</b>
                  {cres.verdict !== 'exact' && (
                    <span className="small">
                      Đáp án trong câu: <span className="jp ins" style={{ fontSize: 17 }}>{cres.hidden}</span>
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : flipped ? null : (
          <div className="front">
            <div className="word-big" lang="ja">{n.word}</div>
            {furi && n.reading && <div className="reading">{n.reading}</div>}
          </div>
        )}

        {card.write && !flipped ? null : !flipped ? (
          <div className="row" style={{ justifyContent: 'center', marginTop: 'auto' }}>
            <button className="btn" onClick={() => setFuri((f) => !f)} aria-pressed={furi}>
              <Languages size={16} /> {furi ? 'Ẩn cách đọc' : 'Gợi ý cách đọc'}
            </button>
            {card.cloze ? (
              <button className="btn lg primary" onClick={() => void submitCloze()}>
                <Eye size={18} /> {answer.trim() ? 'Kiểm tra' : 'Xem đáp án'} <kbd className="on-primary">Enter</kbd>
              </button>
            ) : (
              <button className="btn lg primary" onClick={flip}>
                <Eye size={18} /> Xem đáp án <kbd className="on-primary">Space</kbd>
              </button>
            )}
          </div>
        ) : (
          <div className="stack" style={card.cloze || card.write ? { borderTop: '1px solid var(--border)', paddingTop: 16 } : undefined}>
            <WordHead note={n} />
            <NoteBody
              note={n}
              sentences={card.sentences.filter((s) => s.id !== card.cloze?.id && s.id !== card.write?.id)}
            />
          </div>
        )}
      </div>

      {flipped && (
        <div className="grades" role="group" aria-label="Chấm mức nhớ">
          {GRADES.map((g) => (
            <button key={g.r} className={`grade g${g.r} ${suggested === g.r ? 'suggested' : ''}`} onClick={() => grade(g.r)}>
              <span>
                {g.label} <kbd>{g.r}</kbd>
              </span>
              <small>{suggested === g.r ? 'Gợi ý · ' : ''}{card.previews[g.r]}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

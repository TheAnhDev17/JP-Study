import { useEffect, useId, useRef, useState, type ReactElement, type SyntheticEvent } from 'react';
import type { Span, Token } from '../../shared/types';
import { api } from '../api';
import { usePrefs } from '../prefs';
import { useLookup } from './Lookup';

interface Props {
  text: string;
  /** chars hidden behind a blank (cloze front) */
  mask?: Span | null;
  /** chars highlighted (cloze back, headword) */
  highlight?: Span | null;
  size?: 'md' | 'lg';
  /** force furigana on/off for this block, else the setting decides */
  furigana?: boolean;
}

const overlaps = (t: Token, s?: Span | null) => !!s && t.start < s.end && t.end > s.start;

/** Japanese sentence: furigana + every word clickable (lookup); select a phrase to look it up. */
export function JpText({ text, mask, highlight, size = 'md', furigana }: Props) {
  const [tokens, setTokens] = useState<Token[] | null>(null);
  const { settings } = usePrefs();
  const { open, current } = useLookup();
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let alive = true;
    setTokens(null);
    api.tokenize(text).then((t) => alive && setTokens(t), () => alive && setTokens([]));
    return () => {
      alive = false;
    };
  }, [text]);

  const mode = furigana === undefined ? settings?.furigana ?? 'unknown' : furigana ? 'all' : 'none';
  const showRt = (t: Token) => mode === 'all' || (mode === 'unknown' && !t.known);

  const onToken = (e: SyntheticEvent<HTMLSpanElement>, t: Token, i: number) => {
    const sel = window.getSelection();
    if (sel && sel.toString().trim().length > 1) return; // phrase selection handled on mouseup
    open({ text: t.surface, base: t.base, reading: t.reading, sentence: text, rect: e.currentTarget.getBoundingClientRect(), key: `${id}:${i}` });
  };

  const onMouseUp = () => {
    const sel = window.getSelection();
    const phrase = sel?.toString().replace(/\s+/g, '') ?? '';
    if (!sel || phrase.length < 2 || !ref.current?.contains(sel.anchorNode)) return;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    open({ text: phrase, base: phrase, reading: null, sentence: text, rect, key: `${id}:sel` });
  };

  if (!tokens) return <span className={`jptext ${size === 'lg' ? 'lg' : ''}`}>{text}</span>;
  if (!tokens.length) return <span className={`jptext ${size === 'lg' ? 'lg' : ''}`}>{text}</span>;

  const out: ReactElement[] = [];
  let blanked = false;
  tokens.forEach((t, i) => {
    if (overlaps(t, mask)) {
      if (!blanked) out.push(<span key={i} className="blank" aria-label="chỗ trống">？</span>);
      blanked = true;
      return;
    }
    const cls = ['tok', overlaps(t, highlight) ? 'hl' : '', current === `${id}:${i}` ? 'open' : ''].join(' ');
    const isWord = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9]/u.test(t.surface);
    if (!isWord) {
      out.push(<span key={i}>{t.surface}</span>);
      return;
    }
    out.push(
      <span key={i} className={cls} role="button"
        tabIndex={0}
        onClick={(e) => onToken(e, t, i)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), e.stopPropagation(), onToken(e, t, i))}
        title={t.base !== t.surface ? t.base : undefined}>
        {t.segs.map((s, k) =>
          s.rt && showRt(t) ? (
            <ruby key={k}>
              {s.text}
              <rt>{s.rt}</rt>
            </ruby>
          ) : (
            <span key={k}>{s.text}</span>
          ),
        )}
      </span>,
    );
  });
  return (
    <span ref={ref} className={`jptext ${size === 'lg' ? 'lg' : ''}`} onMouseUp={onMouseUp} lang="ja">
      {out}
    </span>
  );
}

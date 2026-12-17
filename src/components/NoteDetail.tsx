import { Loader2, Mic, Sparkles, Volume2, Wand2 } from 'lucide-react';
import { useState } from 'react';
import type { Note, Sentence } from '../../shared/types';
import { SOURCE_LABEL } from '../api';
import { hasVi } from '../../shared/vi';
import { glossText, useGloss } from '../gloss';
import { usePrefs } from '../prefs';
import { JpText } from './JpText';
import { SentenceExplain } from './SentenceExplain';
import { SpeakCheck } from './SpeakCheck';

/** Word header: big word + reading + meaning. */
export function WordHead({ note, showReading = true }: { note: Note; showReading?: boolean }) {
  const { speak } = usePrefs();
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ gap: 14 }}>
        <span className="word-big" lang="ja">{note.word}</span>
        <button className="btn icon ghost" onClick={() => speak(note.reading || note.word)} aria-label="Phát âm" title="Phát âm">
          <Volume2 size={20} />
        </button>
      </div>
      {showReading && (note.reading || note.han_viet) && (
        <div className="row" style={{ gap: 16 }}>
          {note.reading && <span className="reading">{note.reading}</span>}
          {note.han_viet && <span className="muted">Hán Việt: {note.han_viet}</span>}
        </div>
      )}
    </div>
  );
}

/** Meaning, usage, note and every example sentence. */
export function NoteBody({
  note,
  sentences,
  highlightWord = true,
  onEnrich,
  enriching = false,
}: {
  note: Note;
  sentences: Sentence[];
  highlightWord?: boolean;
  /** AI fills missing meaning / usage / example sentences */
  onEnrich?: () => void;
  enriching?: boolean;
}) {
  const { speak } = usePrefs();
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [talk, setTalk] = useState<Set<number>>(new Set());
  const toggleTalk = (id: number) =>
    setTalk((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggle = (id: number) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const vi = hasVi(note.meaning_vi);
  const en = note.meaning_en || (vi ? null : note.meaning_vi);
  const gloss = useGloss(vi || enriching ? [] : [{ word: note.word, reading: note.reading, en }]);
  const lacking = !vi || !note.usage || sentences.length === 0;
  return (
    <div className="stack">
      <div>
        <div className="meaning">{vi ? note.meaning_vi : glossText(gloss, note.word, en)}</div>
      </div>
      {note.usage && (
        <div>
          <div className="label">Khi nào dùng</div>
          <div className="prewrap">{note.usage}</div>
        </div>
      )}
      {sentences.length > 0 && (
        <div>
          <div className="label">Câu dùng thực tế</div>
          {sentences.map((s) => {
            const at = highlightWord ? s.jp.indexOf(note.word) : -1;
            return (
              <div key={s.id} className="sentence">
                <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                  <div style={{ flex: 1 }}>
                    <JpText text={s.jp} highlight={at >= 0 ? { start: at, end: at + note.word.length } : null} />
                  </div>
                  <button className="btn icon ghost" onClick={() => speak(s.jp)} aria-label="Đọc câu" title="Đọc câu">
                    <Volume2 size={18} />
                  </button>
                  <button
                    className="btn icon ghost"
                    onClick={() => toggle(s.id)}
                    aria-label="Giải thích cả câu"
                    aria-expanded={open.has(s.id)}
                    title="Giải thích cả câu (AI)"
                  >
                    <Sparkles size={18} />
                  </button>
                  <button className="btn icon ghost" onClick={() => toggleTalk(s.id)} aria-label="Luyện nói câu này" aria-expanded={talk.has(s.id)} title="Luyện nói câu này">
                    <Mic size={18} />
                  </button>
                </div>
                {s.vi && <div className="vi">{s.vi}</div>}
                {s.ai ? <span className="chip ai">AI tạo</span> : null}
                {open.has(s.id) && <SentenceExplain text={s.jp} />}
                {talk.has(s.id) && (
                  <div style={{ marginTop: 8 }}>
                    <SpeakCheck text={s.jp} sentenceId={s.id} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {onEnrich && lacking && (
        <div>
          <button className="btn sm" onClick={onEnrich} disabled={enriching}>
            {enriching ? <Loader2 size={14} className="spin" /> : <Wand2 size={14} />}
            {enriching ? 'AI đang bổ sung… (5–15 giây)' : 'AI bổ sung nghĩa, cách dùng, câu ví dụ'}
          </button>
        </div>
      )}
      {note.note && (
        <div>
          <div className="label">Ghi chú</div>
          <div className="prewrap small">{note.note}</div>
        </div>
      )}
      <div className="row small muted">
        {note.tags.split(',').filter(Boolean).map((t) => (
          <span key={t} className="chip">{SOURCE_LABEL[t] ?? t}</span>
        ))}
      </div>
    </div>
  );
}

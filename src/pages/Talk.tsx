import { ArrowLeft, CalendarDays, Check, Flag, Languages, Loader2, MessagesSquare, Play, RefreshCw, Send, Square, Trash2, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Roleplay, RoleplayItem, Scenario, Weekly } from '../../shared/types';
import { api } from '../api';
import { Feedback } from '../components/Feedback';
import { JpText } from '../components/JpText';
import { useLookup } from '../components/Lookup';
import { MicInput } from '../components/MicInput';
import { usePrefs } from '../prefs';

type Tab = 'roleplay' | 'weekly';

export function Talk() {
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem('talk-tab') as Tab) || 'roleplay');
  const pick = (t: Tab) => {
    setTab(t);
    sessionStorage.setItem('talk-tab', t);
  };
  return (
    <div className="page stack">
      <h1 style={{ margin: 0 }}>Hội thoại</h1>
      <div className="tabs" role="tablist">
        <button className="tab" role="tab" aria-selected={tab === 'roleplay'} onClick={() => pick('roleplay')}>
          <MessagesSquare size={16} /> Đóng vai với AI
        </button>
        <button className="tab" role="tab" aria-selected={tab === 'weekly'} onClick={() => pick('weekly')}>
          <CalendarDays size={16} /> Hội thoại tuần
        </button>
      </div>
      {tab === 'roleplay' ? <RoleplayTab /> : <WeeklyTab />}
    </div>
  );
}

// ---------- role-play ----------

function RoleplayTab() {
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [history, setHistory] = useState<RoleplayItem[]>([]);
  const [cur, setCur] = useState<Roleplay | null>(null);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const loadHistory = useCallback(() => api.roleplays().then(setHistory).catch(() => {}), []);
  useEffect(() => {
    api.scenarios().then(setScenarios).catch(() => {});
    void loadHistory();
  }, [loadHistory]);

  const start = async (id: string) => {
    setBusy(id);
    setErr('');
    try {
      setCur(await api.startRoleplay(id, id === 'custom' ? custom : ''));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (cur)
    return (
      <Session
        key={cur.id}
        initial={cur}
        onBack={() => {
          setCur(null);
          void loadHistory();
        }}
      />
    );

  return (
    <div className="stack">
      <div className="small muted">
        Chọn tình huống. AI đóng vai người Nhật, bạn trả lời bằng tiếng Nhật (gõ hoặc bấm <b>Nói</b>). Mỗi câu được chấm và sửa ngay; chưa biết nói thì gõ tiếng Việt, AI sẽ chỉ cách nói.
      </div>
      {err && <div className="err small">{err}</div>}
      <div className="pick-grid">
        {scenarios.map((s) => (
          <button key={s.id} className="pick" onClick={() => start(s.id)} disabled={!!busy}>
            <b className="row" style={{ gap: 6 }}>
              {busy === s.id && <Loader2 size={14} className="spin" />} {s.title}
            </b>
            <span>{s.goal}</span>
          </button>
        ))}
      </div>
      <div className="card stack" style={{ gap: 10 }}>
        <b>Tình huống của riêng bạn</b>
        <textarea
          className="input"
          rows={2}
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          placeholder="VD: Khách hỏi vì sao màn hình tìm kiếm chậm, mình giải thích nguyên nhân và đề xuất thêm index…"
          aria-label="Tình huống tự nhập"
        />
        <div>
          <button className="btn primary" onClick={() => start('custom')} disabled={!custom.trim() || !!busy}>
            {busy === 'custom' ? <Loader2 size={16} className="spin" /> : <Play size={16} />} Bắt đầu
          </button>
        </div>
      </div>
      {busy && <div className="small muted">AI đang chuẩn bị tình huống… (5–15 giây)</div>}
      {history.length > 0 && (
        <div className="card">
          <h2>Đã luyện</h2>
          <table className="list">
            <tbody>
              {history.map((h) => (
                <tr key={h.id} className="click" onClick={() => api.roleplay(h.id).then(setCur)}>
                  <td>{h.title}</td>
                  <td className="small muted">{h.turns} lượt</td>
                  <td className="small">{h.score === null ? <span className="muted">chưa chấm</span> : `${h.score}/100`}</td>
                  <td className="small muted">{new Date(h.updated_at).toLocaleDateString('vi-VN')}</td>
                  <td style={{ width: 40 }}>
                    <button
                      className="btn icon ghost sm"
                      aria-label={`Xoá ${h.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void api.deleteRoleplay(h.id).then(loadHistory);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Session({ initial, onBack }: { initial: Roleplay; onBack: () => void }) {
  const { speak } = usePrefs();
  const { close } = useLookup();
  const [r, setR] = useState(initial);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'turn' | 'finish' | null>(null);
  const [err, setErr] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(() => localStorage.getItem('rp-autospeak') !== '0');
  const [showVi, setShowVi] = useState<Record<number, boolean>>({});
  const [ended, setEnded] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const ta = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [r.messages.length, r.summary, busy]);
  useEffect(() => {
    if (autoSpeak && !initial.summary && initial.messages.length === 1) speak(initial.messages[0].jp);
    ta.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy('turn');
    setErr('');
    close();
    try {
      const next = await api.turn(r.id, t);
      setR(next);
      setText('');
      if (next.done) setEnded(true);
      const last = next.messages[next.messages.length - 1];
      if (autoSpeak && last.role === 'ai') speak(last.jp);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
      ta.current?.focus();
    }
  };

  const finish = async () => {
    setBusy('finish');
    setErr('');
    try {
      setR(await api.finishRoleplay(r.id));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const turns = r.messages.filter((m) => m.role === 'me').length;
  return (
    <div className="stack">
      <div className="row">
        <button className="btn sm ghost" onClick={onBack}>
          <ArrowLeft size={14} /> Tình huống khác
        </button>
        <b>{r.title}</b>
        <span className="spacer" />
        <label className="row small" style={{ gap: 6 }}>
          <input
            type="checkbox"
            checked={autoSpeak}
            onChange={(e) => {
              setAutoSpeak(e.target.checked);
              localStorage.setItem('rp-autospeak', e.target.checked ? '1' : '0');
            }}
          />
          Tự đọc câu của đối tác
        </label>
      </div>
      {r.brief && (
        <div className="brief">
          <div className="label">Dữ kiện tình huống</div>
          {r.brief}
        </div>
      )}
      <div className="chat">
        {r.messages.map((m, i) =>
          m.role === 'ai' ? (
            <div key={i} className="msg ai">
              <span className="who">Đối tác</span>
              <div className="bubble">
                <JpText text={m.jp} />
                {showVi[i] && m.vi && <div className="vi small">{m.vi}</div>}
              </div>
              <div className="row" style={{ gap: 4 }}>
                <button className="btn sm ghost" onClick={() => speak(m.jp)}>
                  <Volume2 size={14} /> Nghe
                </button>
                {m.vi && (
                  <button className="btn sm ghost" onClick={() => setShowVi((s) => ({ ...s, [i]: !s[i] }))} aria-pressed={!!showVi[i]}>
                    <Languages size={14} /> {showVi[i] ? 'Ẩn dịch' : 'Dịch'}
                  </button>
                )}
              </div>
              {m.hint && i === r.messages.length - 1 && !r.summary && <div className="hint">Gợi ý: {m.hint}</div>}
            </div>
          ) : (
            <div key={i} className="msg me">
              <span className="who">Bạn</span>
              <div className="bubble" lang="ja">{m.jp}</div>
              {m.feedback && m.feedback.verdict !== 'good' && (
                <Feedback verdict={m.feedback.verdict} comment={m.feedback.comment} corrected={m.feedback.corrected} natural={m.feedback.natural} issues={m.feedback.issues} answer={m.jp} />
              )}
              {m.feedback?.verdict === 'good' && (
                <span className="small" style={{ color: 'var(--good)' }}>
                  <Check size={14} style={{ verticalAlign: -2 }} /> {m.feedback.comment || 'Tốt'}
                </span>
              )}
            </div>
          ),
        )}
        {busy === 'turn' && (
          <div className="msg ai">
            <span className="small muted">
              <Loader2 size={14} className="spin" style={{ verticalAlign: -2 }} /> Đối tác đang trả lời và chấm câu của bạn… (5–15 giây)
            </span>
          </div>
        )}
      </div>

      {r.summary ? (
        <div className="card stack" style={{ gap: 10 }}>
          <div className="row">
            <h2 style={{ margin: 0 }}>Kết quả</h2>
            <b style={{ fontSize: 22 }}>{r.summary.score}/100</b>
          </div>
          {r.summary.strengths.length > 0 && (
            <div>
              <div className="label">Làm tốt</div>
              <ul className="issues">{r.summary.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul>
            </div>
          )}
          {r.summary.improve.length > 0 && (
            <div>
              <div className="label">Cần cải thiện</div>
              <ul className="issues">{r.summary.improve.map((s, i) => <li key={i}>{s}</li>)}</ul>
            </div>
          )}
          {r.summary.phrases.length > 0 && (
            <div>
              <div className="label">Câu nên thuộc (bấm từ để tra / thêm vào bộ học)</div>
              {r.summary.phrases.map((p, i) => (
                <div key={i} className="sentence">
                  <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                    <div style={{ flex: 1 }}>
                      <JpText text={p.jp} />
                      <div className="vi small">{p.vi}</div>
                    </div>
                    <button className="btn icon ghost" onClick={() => speak(p.jp)} aria-label="Đọc câu">
                      <Volume2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div>
            <button className="btn" onClick={onBack}>
              <RefreshCw size={16} /> Luyện tình huống khác
            </button>
          </div>
        </div>
      ) : (
        <div className="composer">
          {ended && <div className="hint">Đối tác đã kết thúc hội thoại — bấm “Kết thúc & chấm” để xem đánh giá.</div>}
          <textarea
            ref={ta}
            lang="ja"
            className="input jp"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Trả lời bằng tiếng Nhật… (Ctrl+Enter để gửi)"
            aria-label="Câu trả lời của bạn"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <div className="row">
            <button className="btn primary" onClick={send} disabled={!text.trim() || !!busy}>
              <Send size={16} /> Gửi
            </button>
            <MicInput onText={(t) => setText((x) => (x ? `${x}${t}` : t))} disabled={!!busy} />
            <span className="spacer" />
            {err && <span className="err small">{err}</span>}
            <button className="btn" onClick={finish} disabled={!!busy || turns === 0}>
              {busy === 'finish' ? <Loader2 size={16} className="spin" /> : <Flag size={16} />} Kết thúc & chấm
            </button>
          </div>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

// ---------- weekly dialogue ----------

function WeeklyTab() {
  const { speak, speakAll } = usePrefs();
  const [w, setW] = useState<(Weekly & { week: string; variant: number }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [vi, setVi] = useState(false);
  const [playing, setPlaying] = useState(-1);
  const [picked, setPicked] = useState<Record<number, number>>({});

  const load = useCallback(async (variant: number) => {
    setBusy(true);
    setErr('');
    setPicked({});
    try {
      const r = await api.weekly(variant);
      setW(r);
      localStorage.setItem(`weekly-variant:${r.week}`, String(r.variant));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    // re-open the variant last generated this week (cached on the server)
    const keys = Object.keys(localStorage).filter((k) => k.startsWith('weekly-variant:')).sort();
    const last = keys.length ? Number(localStorage.getItem(keys[keys.length - 1])) || 0 : 0;
    void load(last);
    return () => speechSynthesis.cancel();
  }, [load]);

  if (busy && !w)
    return (
      <div className="card empty">
        <Loader2 size={20} className="spin" /> AI đang viết hội thoại từ các từ bạn học tuần này… (10–20 giây)
      </div>
    );
  if (err && !w) return <div className="err">{err}</div>;
  if (!w) return null;

  const play = () => {
    if (playing >= 0) {
      speechSynthesis.cancel();
      setPlaying(-1);
      return;
    }
    speakAll(
      w.lines.map((l) => l.jp),
      (i) => setPlaying(i),
    );
  };

  return (
    <div className="stack">
      <div className="card stack" style={{ gap: 10 }}>
        <div className="row">
          <h2 style={{ margin: 0 }}>{w.title || 'Hội thoại tuần'}</h2>
          <span className="spacer" />
          <button className="btn sm" onClick={() => load(w.variant + 1)} disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Tạo bài khác
          </button>
        </div>
        {w.situation && <div className="small muted">{w.situation}</div>}
        <div className="row" style={{ gap: 6 }}>
          <span className="small muted">Từ của tuần:</span>
          {w.words.map((x) => (
            <span key={x.word} className="chip" title={x.meaning_vi ?? ''}>
              <span className="jp">{x.word}</span>
            </span>
          ))}
        </div>
        <div className="row">
          <button className="btn primary" onClick={play}>
            {playing >= 0 ? <Square size={16} /> : <Play size={16} />} {playing >= 0 ? 'Dừng' : 'Nghe cả bài'}
          </button>
          <button className="btn" onClick={() => setVi((v) => !v)} aria-pressed={vi}>
            <Languages size={16} /> {vi ? 'Ẩn bản dịch' : 'Hiện bản dịch'}
          </button>
        </div>
        {err && <div className="err small">{err}</div>}
      </div>

      <div className="card stack" style={{ gap: 4 }}>
        {w.lines.map((l, i) => (
          <div key={i} className="sentence" style={playing === i ? { background: 'var(--hl)', borderRadius: 6 } : undefined}>
            <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 10 }}>
              <span className="who jp" style={{ minWidth: 56, paddingTop: 10 }}>{l.speaker}</span>
              <div style={{ flex: 1 }}>
                <JpText text={l.jp} />
                {vi && <div className="vi small">{l.vi}</div>}
              </div>
              <button className="btn icon ghost" onClick={() => speak(l.jp)} aria-label={`Đọc câu ${i + 1}`}>
                <Volume2 size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {w.questions.length > 0 && (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>Kiểm tra hiểu bài</h2>
          {w.questions.map((q, qi) => {
            const ans = picked[qi];
            return (
              <fieldset key={qi} className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
                <legend style={{ fontWeight: 600, marginBottom: 6 }}>
                  {qi + 1}. {q.q}
                </legend>
                {q.options.map((o, oi) => {
                  const show = ans !== undefined;
                  const color = show && oi === q.answer ? 'var(--good)' : show && oi === ans ? 'var(--again)' : undefined;
                  return (
                    <label key={oi} className="row" style={{ gap: 8, color }}>
                      <input type="radio" name={`q${qi}`} checked={ans === oi} disabled={show} onChange={() => setPicked((p) => ({ ...p, [qi]: oi }))} />
                      {o}
                      {show && oi === q.answer && <Check size={14} aria-label="Đáp án đúng" />}
                    </label>
                  );
                })}
                {ans !== undefined && <div className="small muted">{q.explain}</div>}
              </fieldset>
            );
          })}
        </div>
      )}
    </div>
  );
}

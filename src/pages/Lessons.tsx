import { ArrowRight, BookOpenText, Check, CheckCheck, Languages, X, GraduationCap, Loader2, Mail, PenLine, RefreshCw, Shuffle, Table2, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeigoRow, Lesson, MailGrade, RewriteGrade, RewriteTask } from '../../shared/types';
import { api } from '../api';
import { Feedback, VERDICT_UI } from '../components/Feedback';
import { JpText } from '../components/JpText';
import { fill, FORMS, PAIRS, QUIZ, type GrammarQ } from '../data/grammar';
import { usePrefs } from '../prefs';

type Tab = 'keigo' | 'grammar' | 'read' | 'mail';

export function Lessons() {
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem('lessons-tab') as Tab) || 'keigo');
  useEffect(() => {
    api.lessons().then(setLessons).catch(() => setLessons([]));
  }, []);
  const pick = (t: Tab) => {
    setTab(t);
    sessionStorage.setItem('lessons-tab', t);
  };
  if (!lessons) return null;
  return (
    <div className="page stack" style={tab === 'read' ? { maxWidth: 1100 } : undefined}>
      <h1 style={{ margin: 0 }}>Bài học</h1>
      <div className="tabs" role="tablist">
        <button className="tab" role="tab" aria-selected={tab === 'keigo'} onClick={() => pick('keigo')}>
          <GraduationCap size={16} /> Kính ngữ
        </button>
        <button className="tab" role="tab" aria-selected={tab === 'grammar'} onClick={() => pick('grammar')}>
          <Languages size={16} /> Ngữ pháp
        </button>
        <button className="tab" role="tab" aria-selected={tab === 'read'} onClick={() => pick('read')}>
          <Mail size={16} /> Mail & họp
        </button>
        <button className="tab" role="tab" aria-selected={tab === 'mail'} onClick={() => pick('mail')}>
          <PenLine size={16} /> Viết mail
        </button>
      </div>
      {!lessons.length && tab !== 'grammar' && (
        <div className="card empty">
          Chưa có bài học — chạy <code>npm run import -- "&lt;file Excel&gt;"</code> để nạp sheet 尊敬語 / MailPresentation / Bố cục email.
        </div>
      )}
      {tab === 'grammar' && <GrammarTab />}
      {!!lessons.length && tab === 'keigo' && <KeigoTab lessons={lessons} />}
      {!!lessons.length && tab === 'read' && <ReadTab lessons={lessons} />}
      {!!lessons.length && tab === 'mail' && <MailTab lessons={lessons} />}
    </div>
  );
}

// ---------- keigo ----------

type Mode = 'table' | 'drill' | 'rewrite';

function KeigoTab({ lessons }: { lessons: Lesson[] }) {
  const [mode, setMode] = useState<Mode>('table');
  const rows = lessons.filter((l) => l.kind === 'keigo');
  const fixes = lessons.filter((l) => l.kind === 'keigo-fix');
  return (
    <div className="stack">
      <div className="row" role="group" aria-label="Chế độ">
        <button className={`btn sm ${mode === 'table' ? 'primary' : ''}`} onClick={() => setMode('table')} aria-pressed={mode === 'table'}>
          <Table2 size={14} /> Bảng 30 kính ngữ hay dùng
        </button>
        <button className={`btn sm ${mode === 'drill' ? 'primary' : ''}`} onClick={() => setMode('drill')} aria-pressed={mode === 'drill'}>
          <Shuffle size={14} /> Luyện nhanh
        </button>
        <button className={`btn sm ${mode === 'rewrite' ? 'primary' : ''}`} onClick={() => setMode('rewrite')} aria-pressed={mode === 'rewrite'}>
          <PenLine size={14} /> Viết lại câu (AI chấm)
        </button>
      </div>
      {mode === 'table' && <KeigoTable rows={rows} fixes={fixes} />}
      {mode === 'drill' && <KeigoDrill rows={rows} fixes={fixes} />}
      {mode === 'rewrite' && <Rewrite />}
    </div>
  );
}

const body = (l: Lesson) => JSON.parse(l.body) as KeigoRow & { wrong: string; right: string };

function KeigoTable({ rows, fixes }: { rows: Lesson[]; fixes: Lesson[] }) {
  const { speak } = usePrefs();
  return (
    <>
      <div className="small muted">
        Tôn kính ngữ (尊敬語): hành động của <b>đối phương</b> — nâng người ta lên. Khiêm nhường ngữ (謙譲語): hành động của <b>mình</b> — hạ mình xuống. Bấm vào chữ để nghe.
      </div>
      <table className="list keigo">
        <thead>
          <tr>
            <th>Thể thường</th>
            <th>尊敬語 (đối phương làm)</th>
            <th>謙譲語 (mình làm)</th>
            <th>丁寧語</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => {
            const r = body(l);
            return (
              <tr key={l.id}>
                {[r.base, r.sonkei, r.kenjo, r.teinei].map((c, i) => (
                  <td key={i}>
                    {c && (
                      <span role="button" tabIndex={0} onClick={() => speak(c.replace(/[（(][^）)]*[）)]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && speak(c)} style={{ cursor: 'pointer' }}>
                        {c}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="card">
        <h2>Nói sai hay gặp → cách nói đúng</h2>
        {fixes.map((l) => {
          const f = body(l);
          return (
            <div key={l.id} className="row jp" style={{ padding: '6px 0', fontSize: 17 }}>
              <span className="del">{f.wrong}</span> → <span className="ins">{f.right}</span>
              <button className="btn icon ghost sm" onClick={() => speak(f.right)} aria-label={`Đọc ${f.right}`}>
                <Volume2 size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}

type Q = { lesson: Lesson; ask: 'sonkei' | 'kenjo' | 'right' };

function makeQuiz(rows: Lesson[], fixes: Lesson[]): Q[] {
  const qs: Q[] = [];
  for (const l of rows) {
    const r = body(l);
    if (r.sonkei) qs.push({ lesson: l, ask: 'sonkei' });
    if (r.kenjo) qs.push({ lesson: l, ask: 'kenjo' });
  }
  for (const l of fixes) qs.push({ lesson: l, ask: 'right' });
  for (let i = qs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [qs[i], qs[j]] = [qs[j], qs[i]];
  }
  return qs.slice(0, 10);
}

function KeigoDrill({ rows, fixes }: { rows: Lesson[]; fixes: Lesson[] }) {
  const { speak } = usePrefs();
  const [quiz, setQuiz] = useState(() => makeQuiz(rows, fixes));
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState('');
  const [res, setRes] = useState<{ ok: boolean; expected: string } | null>(null);
  const [right, setRight] = useState(0);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, [i]);

  if (i >= quiz.length)
    return (
      <div className="card empty stack" style={{ alignItems: 'center' }}>
        <div>
          Đúng {right} / {quiz.length}. Câu sai đã vào <b>Sổ lỗi</b>.
        </div>
        <button
          className="btn primary"
          onClick={() => {
            setQuiz(makeQuiz(rows, fixes));
            setI(0);
            setRight(0);
          }}
        >
          <Shuffle size={16} /> Làm 10 câu khác
        </button>
      </div>
    );

  const q = quiz[i];
  const b = body(q.lesson);
  const next = () => {
    setI((x) => x + 1);
    setAnswer('');
    setRes(null);
  };
  const check = async () => {
    if (res) return next();
    setBusy(true);
    try {
      const r = await api.keigoCheck(q.lesson.id, q.ask, answer);
      setRes(r);
      if (r.ok) setRight((x) => x + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card stack">
      <div className="row small muted">
        <span>Câu {i + 1} / {quiz.length}</span>
        <span className="spacer" />
        <span>Đúng {right}</span>
      </div>
      {q.ask === 'right' ? (
        <div>
          <div className="label">Nói lại cho lịch sự / đúng mực</div>
          <div className="jp" style={{ fontSize: 24 }}>{b.wrong}</div>
        </div>
      ) : (
        <div>
          <div className="label">{q.ask === 'sonkei' ? '尊敬語 — khi đối phương làm' : '謙譲語 — khi mình làm'}</div>
          <div className="jp" style={{ fontSize: 30, fontWeight: 600 }}>{b.base}</div>
          <div className="small muted">Gõ dạng từ điển (vd. おっしゃる, 申す), một đáp án là đủ.</div>
        </div>
      )}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void check();
        }}
      >
        <input ref={input} type="text" lang="ja" className="jp" style={{ flex: 1, fontSize: 18 }} value={answer} onChange={(e) => setAnswer(e.target.value)} readOnly={!!res} aria-label="Câu trả lời" />
        <button className="btn primary" disabled={busy}>
          {busy ? <Loader2 size={16} className="spin" /> : <CheckCheck size={16} />} {res ? 'Câu tiếp' : 'Kiểm tra'} <kbd className="on-primary">Enter</kbd>
        </button>
      </form>
      {res && (
        <div className={`result ${res.ok ? 'ok' : 'bad'}`}>
          <b>{res.ok ? 'Đúng' : 'Chưa đúng'}</b>
          <div className="row jp" style={{ fontSize: 17 }}>
            {res.expected}
            <button className="btn icon ghost sm" onClick={() => speak(res.expected.replace(/[（(][^）)]*[）)]/g, ''))} aria-label="Đọc đáp án">
              <Volume2 size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Rewrite() {
  const [variant, setVariant] = useState(0);
  const [tasks, setTasks] = useState<RewriteTask[] | null>(null);
  const [err, setErr] = useState('');
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState('');
  const [hint, setHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<RewriteGrade | null>(null);

  useEffect(() => {
    setTasks(null);
    setErr('');
    setI(0);
    api.keigoTasks(variant).then(setTasks, (e: Error) => setErr(e.message));
  }, [variant]);

  if (err) return <div className="err">{err}</div>;
  if (!tasks)
    return (
      <div className="card empty">
        <Loader2 size={18} className="spin" /> AI đang ra đề… (5–10 giây)
      </div>
    );
  const t = tasks[i];
  if (!t)
    return (
      <div className="card empty stack" style={{ alignItems: 'center' }}>
        Xong {tasks.length} câu.
        <button className="btn primary" onClick={() => setVariant((v) => v + 1)}>
          <RefreshCw size={16} /> Ra đề khác
        </button>
      </div>
    );

  const grade = async () => {
    if (!answer.trim() || busy) return;
    setBusy(true);
    setErr('');
    try {
      setRes(await api.keigoGrade(t, answer));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const next = () => {
    setI((x) => x + 1);
    setAnswer('');
    setRes(null);
    setHint(false);
  };

  return (
    <div className="card stack">
      <div className="row small muted">
        Câu {i + 1} / {tasks.length}
        <span className="spacer" />
        <button className="btn sm ghost" onClick={() => setVariant((v) => v + 1)}>
          <RefreshCw size={14} /> Đề khác
        </button>
      </div>
      <div>
        <div className="label">Viết lại cho lịch sự — {t.situation}</div>
        <JpText text={t.plain} size="lg" />
      </div>
      {hint ? <div className="hint">{t.hint}</div> : <div><button className="btn sm ghost" onClick={() => setHint(true)}>Gợi ý</button></div>}
      <textarea
        lang="ja"
        className="input jp"
        rows={2}
        value={answer}
        readOnly={!!res}
        onChange={(e) => setAnswer(e.target.value)}
        placeholder="Câu kính ngữ… (Ctrl+Enter để chấm)"
        aria-label="Câu viết lại"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void (res ? next() : grade());
          }
        }}
      />
      <div className="row">
        {res ? (
          <button className="btn primary" onClick={next}>Câu tiếp</button>
        ) : (
          <button className="btn primary" onClick={grade} disabled={!answer.trim() || busy}>
            {busy ? <Loader2 size={16} className="spin" /> : <CheckCheck size={16} />} {busy ? 'Đang chấm…' : 'Chấm'}
          </button>
        )}
      </div>
      {res && <Feedback verdict={res.verdict} score={res.score} comment={res.comment} corrected={res.corrected} natural={res.natural} issues={res.issues} answer={answer} />}
    </div>
  );
}

// ---------- reading: mail articles + templates ----------

const JP = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const isJpLine = (s: string) => {
  const jp = [...s].filter((c) => JP.test(c)).length;
  const latin = (s.match(/\p{Script=Latin}/gu) ?? []).length;
  return jp >= 2 && latin <= jp;
};

function Article({ text }: { text: string }) {
  return (
    <div className="article">
      {text.split('\n').map((ln, i) =>
        !ln.trim() ? (
          <div key={i} className="ln" />
        ) : isJpLine(ln) ? (
          <div key={i} className="ln">
            <JpText text={ln} />
          </div>
        ) : (
          <div key={i} className="ln vi">{ln}</div>
        ),
      )}
    </div>
  );
}

function ReadTab({ lessons }: { lessons: Lesson[] }) {
  const items = useMemo(() => lessons.filter((l) => l.kind === 'mail-article' || l.kind === 'mail-template'), [lessons]);
  const [id, setId] = useState<number>(() => Number(sessionStorage.getItem('lesson-id')) || items[0]?.id);
  const cur = items.find((l) => l.id === id) ?? items[0];
  const groups = useMemo(() => {
    const m = new Map<string, Lesson[]>();
    for (const l of items) {
      const g = l.kind === 'mail-template' ? `Mẫu mail · ${l.category}` : l.category;
      m.set(g, [...(m.get(g) ?? []), l]);
    }
    return [...m.entries()];
  }, [items]);
  const main = useRef<HTMLDivElement>(null);
  const open = (l: Lesson) => {
    setId(l.id);
    sessionStorage.setItem('lesson-id', String(l.id));
    main.current?.scrollIntoView({ block: 'start' });
  };
  if (!cur) return null;
  return (
    <div className="split">
      <nav className="side-list" aria-label="Danh sách bài">
        {groups.map(([g, ls]) => (
          <div key={g} style={{ display: 'contents' }}>
            <div className="grp">{g}</div>
            {ls.map((l) => (
              <button key={l.id} aria-current={l.id === cur.id} onClick={() => open(l)}>
                {l.title}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div ref={main} className="card stack" style={{ gap: 10 }}>
        <div className="small muted">{cur.kind === 'mail-template' ? `Mẫu mail · ${cur.category}` : cur.category}</div>
        <h2 className={cur.kind === 'mail-template' ? 'jp' : ''} style={{ margin: 0, fontSize: 19 }}>{cur.title}</h2>
        {cur.kind === 'mail-template' && (
          <div className="small muted">Phần thân (本文) — trước đó là 宛名・挨拶・名乗り, sau đó là 結び・署名. 「」 và 〇〇 là chỗ điền nội dung.</div>
        )}
        <Article text={cur.body} />
      </div>
    </div>
  );
}

// ---------- mail writing ----------

function MailTab({ lessons }: { lessons: Lesson[] }) {
  const templates = lessons.filter((l) => l.kind === 'mail-template');
  const [sel, setSel] = useState<string>(String(templates[0]?.id ?? 'custom'));
  const [custom, setCustom] = useState('');
  const [mail, setMail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<MailGrade | null>(null);
  const [showTpl, setShowTpl] = useState(false);
  const tpl = templates.find((t) => String(t.id) === sel);
  const situation = tpl ? `${tpl.category} — ${tpl.title}` : custom.trim();

  const grade = async () => {
    setBusy(true);
    setErr('');
    try {
      setRes(await api.mailGrade(situation, mail));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <div className="card stack" style={{ gap: 10 }}>
        <label className="row">
          <b>Tình huống</b>
          <select
            value={sel}
            onChange={(e) => {
              setSel(e.target.value);
              setRes(null);
              setShowTpl(false);
            }}
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.category} · {t.title}
              </option>
            ))}
            <option value="custom">Tự nhập tình huống…</option>
          </select>
        </label>
        {sel === 'custom' && (
          <input type="text" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="VD: Báo khách release bị lùi 1 ngày do lỗi môi trường staging" aria-label="Tình huống tự nhập" />
        )}
        <div className="small muted">Viết cả mail: 件名, 宛名, 挨拶, 名乗り, 本文, 結び, 署名. AI chấm bố cục, kính ngữ và viết lại bản tự nhiên.</div>
        <textarea
          lang="ja"
          className="input jp"
          rows={12}
          value={mail}
          onChange={(e) => setMail(e.target.value)}
          placeholder={'件名：…\n\n株式会社〇〇\n〇〇様\n\nいつもお世話になっております。\n…'}
          aria-label="Nội dung mail"
        />
        <div className="row">
          <button className="btn primary" onClick={grade} disabled={busy || mail.trim().length < 10 || !situation}>
            {busy ? <Loader2 size={16} className="spin" /> : <CheckCheck size={16} />} {busy ? 'Đang chấm… (10–20 giây)' : 'Chấm mail'}
          </button>
          {tpl && (
            <button className="btn" onClick={() => setShowTpl((v) => !v)} aria-pressed={showTpl}>
              {showTpl ? 'Ẩn mẫu' : 'Xem mẫu'}
            </button>
          )}
        </div>
        {err && <div className="err small">{err}</div>}
      </div>
      {showTpl && tpl && (
        <div className="card">
          <div className="label">Mẫu phần thân — {tpl.title}</div>
          <Article text={tpl.body} />
        </div>
      )}
      {res && (
        <div className="card stack" style={{ gap: 10 }}>
          <div className={`result ${VERDICT_UI[res.verdict].cls}`}>
            <div className="row">
              <b>{VERDICT_UI[res.verdict].label}</b>
              <span className="small">{res.score}/100</span>
            </div>
            <div className="small">{res.comment}</div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            {res.structure.map((s) => (
              <span key={s.part} className="chip" title={s.comment} style={s.ok ? undefined : { borderColor: 'var(--again)', color: 'var(--again)' }}>
                {s.ok ? <Check size={12} aria-label="đạt" /> : <X size={12} aria-label="thiếu / sai" />} <span className="jp">{s.part}</span>
              </span>
            ))}
          </div>
          {res.structure.filter((s) => !s.ok && s.comment).map((s) => (
            <div key={s.part} className="small">
              <b className="jp">{s.part}</b>: {s.comment}
            </div>
          ))}
          {res.issues.length > 0 && (
            <ul className="issues small">
              {res.issues.map((x, i) => (
                <li key={i}>
                  <span className="jp del">{x.part}</span> → <span className="jp ins">{x.fix}</span> <span className="muted">{x.why}</span>
                </li>
              ))}
            </ul>
          )}
          {res.rewritten && (
            <div>
              <div className="label">Bản viết lại</div>
              <div className="brief jp" lang="ja" style={{ fontSize: 16 }}>{res.rewritten}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- grammar: が/を · られる/させる ----------

function GrammarTab() {
  const [mode, setMode] = useState<'learn' | 'quiz'>('learn');
  return (
    <div className="stack">
      <div className="row" role="group" aria-label="Chế độ">
        <button className={`btn sm ${mode === 'learn' ? 'primary' : ''}`} onClick={() => setMode('learn')} aria-pressed={mode === 'learn'}>
          <BookOpenText size={14} /> Bài giảng
        </button>
        <button className={`btn sm ${mode === 'quiz' ? 'primary' : ''}`} onClick={() => setMode('quiz')} aria-pressed={mode === 'quiz'}>
          <Shuffle size={14} /> Luyện chọn trợ từ / thể
        </button>
      </div>
      {mode === 'learn' ? <GrammarLearn onQuiz={() => setMode('quiz')} /> : <GrammarQuiz />}
    </div>
  );
}

function GrammarLearn({ onQuiz }: { onQuiz: () => void }) {
  const { speak } = usePrefs();
  return (
    <>
      <div className="card stack" style={{ gap: 8 }}>
        <h2 style={{ margin: 0 }}>Quy tắc chính: tự xảy ra → が, có người làm → を</h2>
        <div className="small">
          Tự động từ (自動詞) nói việc <b>tự xảy ra</b>, chủ thể đi với <b className="jp">が</b>. Tha động từ (他動詞) nói việc <b>có người tác động</b>, vật bị tác động đi với <b className="jp">を</b>.
        </div>
        <div className="small">
          Khi báo cáo với khách: <b>việc đã xảy ra</b> → が (不具合<b>が</b>発生しました / 修正<b>が</b>完了しました); <b>việc mình sẽ làm</b> → を (不具合<b>を</b>修正いたします / 今週中に完了させます).
        </div>
      </div>

      <div className="card">
        <h2>Cặp tự / tha động từ hay dùng trong dự án</h2>
        <table className="list keigo">
          <thead>
            <tr>
              <th>Nghĩa</th>
              <th>Tự xảy ra — が</th>
              <th>Có người làm — を</th>
            </tr>
          </thead>
          <tbody>
            {PAIRS.map((p) => (
              <tr key={p.intr}>
                <td style={{ fontFamily: 'var(--font)', fontWeight: 400 }}>{p.vi}</td>
                <td>
                  <b>{p.intr}</b>
                  <div className="small muted">{p.intrEx}</div>
                </td>
                <td>
                  <b>{p.tr}</b>
                  <div className="small muted">{p.trEx}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card stack" style={{ gap: 4 }}>
        <h2>られる・させる・させられる</h2>
        {FORMS.map((f) => (
          <div key={f.form} className="sentence stack" style={{ gap: 6 }}>
            <div>
              <b className="jp">{f.form.split(' — ')[0]}</b> <b>— {f.form.split(' — ')[1]}</b> <span className="small">· {f.meaning}</span>
            </div>
            {f.examples.map((e) => (
              <div key={e.jp} className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <JpText text={e.jp} />
                  <div className="vi small">{e.vi}</div>
                </div>
                <button className="btn icon ghost" onClick={() => speak(e.jp)} aria-label={`Đọc: ${e.jp}`}>
                  <Volume2 size={16} />
                </button>
              </div>
            ))}
            {f.note && <div className="hint">{f.note}</div>}
          </div>
        ))}
      </div>

      <div className="card stack" style={{ gap: 6 }}>
        <h2 style={{ margin: 0 }}>Trợ từ trong 3 trường hợp đặc biệt</h2>
        <ul className="issues small">
          <li>
            <b>Bị động:</b> vật bị tác động thành chủ ngữ (が), người gây ra đi với <b className="jp">に</b> — <span className="jp">仕様がお客様に変更された</span>.
          </li>
          <li>
            <b>させる với người:</b> động từ gốc có tân ngữ → người + <b className="jp">に</b> (<span className="jp">新人に資料を作らせる</span>); không có tân ngữ → người + <b className="jp">を</b> (<span className="jp">新人を客先に行かせる</span>).
          </li>
          <li>
            <b>Thể khả năng:</b> thường dùng <b className="jp">が</b> — <span className="jp">日本語が話せる</span>, <span className="jp">確認が取れる</span>.
          </li>
        </ul>
        <div>
          <button className="btn primary" onClick={onQuiz}>
            <Shuffle size={16} /> Luyện ngay ({QUIZ.length} câu)
          </button>
        </div>
      </div>
    </>
  );
}

const shuffle = <T,>(xs: T[]) => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
/** Shuffle the options too, keeping track of the right one. */
const makeGrammarQuiz = () =>
  shuffle(QUIZ)
    .slice(0, 10)
    .map((q): GrammarQ => {
      const order = shuffle(q.options.map((_, i) => i));
      return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
    });

function GrammarQuiz() {
  const { speak } = usePrefs();
  const [quiz, setQuiz] = useState(makeGrammarQuiz);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const q = quiz[i];

  const choose = (k: number) => {
    if (picked !== null || !q) return;
    setPicked(k);
    const full = fill(q.q, q.options[q.answer]);
    speak(full);
    if (k === q.answer) setRight((x) => x + 1);
    else void api.recordMistake({ kind: 'grammar', context: 'が/を · られる/させる', wrong: fill(q.q, q.options[k]), fix: full, why: q.explain }).catch(() => {});
  };
  const next = () => {
    setI((x) => x + 1);
    setPicked(null);
  };

  useEffect(() => {
    if (picked !== null) nextBtn.current?.focus();
  }, [picked]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target instanceof Element ? e.target : document.body).closest('input,textarea,select')) return;
      const n = Number(e.key);
      if (picked === null && n >= 1 && n <= (q?.options.length ?? 0)) choose(n - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!q)
    return (
      <div className="card empty stack" style={{ alignItems: 'center' }}>
        <div>
          Đúng {right} / {quiz.length}. Câu sai đã vào <b>Sổ lỗi</b> (mục Ngữ pháp).
        </div>
        <button
          className="btn primary"
          onClick={() => {
            setQuiz(makeGrammarQuiz());
            setI(0);
            setRight(0);
          }}
        >
          <Shuffle size={16} /> Làm 10 câu khác
        </button>
      </div>
    );

  const [before, after] = q.q.split('（　）');
  return (
    <div className="card stack">
      <div className="row small muted">
        <span>Câu {i + 1} / {quiz.length}</span>
        <span className="spacer" />
        <span>Đúng {right}</span>
      </div>
      <div className="jp" style={{ fontSize: 24, lineHeight: 1.8 }} lang="ja">
        {before}
        <span className="blank" style={{ display: 'inline-block', minWidth: '3em', borderBottom: '2px solid var(--text)', textAlign: 'center', margin: '0 4px' }}>
          {picked === null ? '？' : q.options[q.answer]}
        </span>
        {after}
      </div>
      <div className="row" role="group" aria-label="Chọn đáp án">
        {q.options.map((o, k) => {
          const st = picked === null ? '' : k === q.answer ? 'ok' : k === picked ? 'bad' : '';
          return (
            <button
              key={k}
              className="btn lg jp"
              onClick={() => choose(k)}
              disabled={picked !== null && st === ''}
              style={st === 'ok' ? { borderColor: 'var(--good)', color: 'var(--good)', borderWidth: 2 } : st === 'bad' ? { borderColor: 'var(--again)', color: 'var(--again)', borderWidth: 2 } : undefined}
            >
              {o} <kbd>{k + 1}</kbd>
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <>
          <div className={`result ${picked === q.answer ? 'ok' : 'bad'}`}>
            <b>{picked === q.answer ? 'Đúng' : 'Chưa đúng'}</b>
            <div className="small">{q.explain}</div>
          </div>
          <JpText text={fill(q.q, q.options[q.answer])} />
          <div className="row">
            <span className="spacer" />
            <button ref={nextBtn} className="btn primary" onClick={next}>
              Câu tiếp <ArrowRight size={16} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

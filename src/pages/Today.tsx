import { BookOpen, BookmarkPlus, Flame, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SourceInfo, Stats, WantedItem } from '../../shared/types';
import { api, SOURCE_LABEL } from '../api';
import type { Page } from '../App';

export function Today({ stats, go, refresh }: { stats: Stats | null; go: (p: Page) => void; refresh: () => void }) {
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [wanted, setWanted] = useState<WantedItem[]>([]);
  useEffect(() => {
    api.sources().then(setSources).catch(() => {});
    api.wanted().then(setWanted).catch(() => {});
  }, [stats]);
  // AI fills missing Vietnamese meanings in the background: look again for about a minute
  const polls = useRef(0);
  const filling = wanted.some((x) => !x.vi) && polls.current < 15;
  useEffect(() => {
    if (!filling) return;
    const t = setTimeout(() => {
      polls.current++;
      api.wanted().then(setWanted).catch(() => {});
    }, 4000);
    return () => clearTimeout(t);
  }, [wanted, filling]);
  const unwant = async (id: number) => {
    await api.unwant(id);
    setWanted((w) => w.filter((x) => x.id !== id));
    refresh();
  };
  if (!stats) return null;
  const next = stats.nextDue ? new Date(stats.nextDue) : null;
  return (
    <div className="page stack">
      <h1>Hôm nay</h1>
      <div className="grid-stats">
        <div className="stat"><div className="v">{stats.dueNow}</div><div className="l">Thẻ cần ôn ngay</div></div>
        <div className="stat"><div className="v">{stats.newRemaining}</div><div className="l">Từ mới còn lại · {stats.newPerDay}/ngày{stats.wanted ? ` + ${stats.wanted} tự chọn` : ''}</div></div>
        <div className="stat"><div className="v">{stats.reviewsToday}</div><div className="l">Lượt ôn hôm nay</div></div>
        <div className="stat"><div className="v row" style={{ gap: 6 }}><Flame size={22} color="var(--hard)" />{stats.streak}</div><div className="l">Ngày học liên tiếp</div></div>
      </div>

      <div className="card row" style={{ flexWrap: 'nowrap' }}>
        <div className="stack" style={{ gap: 4, flex: 1, minWidth: 0 }}>
          <b>Thứ tự học</b>
          <span className="muted small">Ôn thẻ đến hạn trước, rồi học từ mới. Từ mới sẽ được nhắc lại trong phiên và các ngày sau.</span>
        </div>
        <button className="btn lg" onClick={() => go('review')} disabled={!stats.dueNow && !stats.learning}>
          <RotateCcw size={18} /> Ôn tập ({stats.dueNow})
        </button>
        <button className="btn lg primary" onClick={() => go('learn')} disabled={!stats.newRemaining}>
          <BookOpen size={18} /> Học từ mới ({stats.newRemaining})
        </button>
      </div>
      {!stats.dueNow && !stats.newRemaining && (
        <div className="card">
          Xong bài hôm nay.{' '}
          {next && <span className="muted">Thẻ tiếp theo đến hạn lúc {next.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}.</span>}
        </div>
      )}

      <WantedCard items={wanted} filling={filling} onRemove={unwant} go={go} />

      <div className="card">
        <h2>Tiến độ theo bộ</h2>
        <div className="stack" style={{ gap: 10 }}>
          {sources.map((s) => (
            <div key={s.source}>
              <div className="row small">
                <span>{SOURCE_LABEL[s.source] ?? s.source}</span>
                <span className="spacer" />
                <span className="muted">{s.learned} / {s.total}</span>
              </div>
              <div className="progress"><div style={{ width: `${(s.learned / Math.max(1, s.total)) * 100}%` }} /></div>
            </div>
          ))}
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>Đã học {stats.learned} / {stats.bank} từ. Bộ “IT lõi” (có câu ví dụ thật) được học trước.</p>
      </div>
    </div>
  );
}

const STATUS: Record<WantedItem['status'], string> = { new: 'Chưa học', learned: 'Đã học hôm nay', review: 'Ôn lại' };

function WantedCard({ items, filling, onRemove, go }: { items: WantedItem[]; filling: boolean; onRemove: (id: number) => void; go: (p: Page) => void }) {
  const toLearn = items.filter((x) => x.status === 'new').length;
  const toReview = items.filter((x) => x.status !== 'new' && x.due > 0).length;
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div className="row">
        <h2 style={{ margin: 0 }}>Cần học hôm nay</h2>
        <span className="muted small">{items.length ? `${items.length} mục · ngoài số từ mới mỗi ngày` : ''}</span>
        <span className="spacer" />
        {toLearn > 0 && (
          <button className="btn sm primary" onClick={() => go('learn')}>
            <BookOpen size={14} /> Học ({toLearn})
          </button>
        )}
        {toReview > 0 && (
          <button className="btn sm" onClick={() => go('review')}>
            <RotateCcw size={14} /> Ôn ({toReview})
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>
          Gặp từ / ngữ pháp muốn học ở bất kỳ câu nào: bấm vào từ, hoặc bôi đen cụm / cả câu → <BookmarkPlus size={13} style={{ verticalAlign: -2 }} /> <b>Học hôm nay</b> (từ đã học thì <b>Ôn lại hôm nay</b>). Mục thêm vào được học ngay, không tính vào số từ mới mỗi ngày.
        </p>
      ) : (
        <ul className="wanted">
          {items.map((x) => (
            <li key={x.id}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <span className="jp" lang="ja" style={{ fontSize: 17 }}>{x.word}</span>
                {x.reading && x.reading !== x.word && <span className="small muted jp"> 【{x.reading}】</span>}
                {!x.vi && filling ? (
                  <div className="small muted">AI đang điền nghĩa tiếng Việt…</div>
                ) : (
                  x.meaning && <div className="small muted">{x.meaning}</div>
                )}
              </div>
              <span className={`tag ${x.status === 'new' ? 'warn' : x.due > 0 ? 'warn' : 'ok'}`}>
                {x.status === 'review' && x.due === 0 ? 'Đã ôn' : STATUS[x.status]}
                {x.status !== 'new' && x.due > 0 ? ` · ${x.due} thẻ` : ''}
              </span>
              <button className="btn icon ghost sm" onClick={() => onRemove(x.id)} aria-label={`Bỏ ${x.word} khỏi danh sách`} title="Bỏ khỏi danh sách">
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

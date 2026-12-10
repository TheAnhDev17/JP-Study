import { BookOpen, Flame, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SourceInfo, Stats } from '../../shared/types';
import { api, SOURCE_LABEL } from '../api';
import type { Page } from '../App';

export function Today({ stats, go }: { stats: Stats | null; go: (p: Page) => void }) {
  const [sources, setSources] = useState<SourceInfo[]>([]);
  useEffect(() => {
    api.sources().then(setSources).catch(() => {});
  }, [stats]);
  if (!stats) return null;
  const next = stats.nextDue ? new Date(stats.nextDue) : null;
  return (
    <div className="page stack">
      <h1>Hôm nay</h1>
      <div className="grid-stats">
        <div className="stat"><div className="v">{stats.dueNow}</div><div className="l">Thẻ cần ôn ngay</div></div>
        <div className="stat"><div className="v">{stats.newRemaining}</div><div className="l">Từ mới còn lại / {stats.newPerDay}</div></div>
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

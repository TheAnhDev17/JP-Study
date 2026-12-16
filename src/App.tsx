import { CircleCheck, TriangleAlert, BookOpen, ChartColumn, Languages, GraduationCap, Home, Library, MessagesSquare, Mic, NotebookPen, Pickaxe, RotateCcw, Settings } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Stats } from '../shared/types';
import { api } from './api';
import { LookupProvider } from './components/Lookup';
import { Bank } from './pages/Bank';
import { Learn } from './pages/Learn';
import { Lessons } from './pages/Lessons';
import { Mistakes } from './pages/Mistakes';
import { Mine } from './pages/Mine';
import { Quick } from './pages/Quick';
import { Speak } from './pages/Speak';
import { Review } from './pages/Review';
import { SettingsPage } from './pages/SettingsPage';
import { StatsPage } from './pages/StatsPage';
import { Talk } from './pages/Talk';
import { Translate } from './pages/Translate';
import { Today } from './pages/Today';
import { PrefsProvider } from './prefs';

export type Page = 'today' | 'learn' | 'review' | 'speak' | 'translate' | 'talk' | 'lessons' | 'mistakes' | 'mine' | 'bank' | 'stats' | 'settings';

const quickText = () => (location.hash.startsWith('#quick=') ? decodeURIComponent(location.hash.slice(7)) : null);

export function App() {
  const [quick, setQuick] = useState<string | null>(quickText);
  useEffect(() => {
    const on = () => setQuick(quickText());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  if (quick !== null)
    return (
      <PrefsProvider>
        <LookupProvider key={quick}>
          <Quick text={quick} />
        </LookupProvider>
      </PrefsProvider>
    );
  return <Main />;
}

function Main() {
  const [page, setPage] = useState<Page>(() => (location.hash.slice(1) as Page) || 'today');
  const [stats, setStats] = useState<Stats | null>(null);
  const [syncMsg, setSyncMsg] = useState('');
  useEffect(() => {
    api
      .sync()
      .then((s) =>
        setSyncMsg(
          s.state === 'conflict'
            ? 'Dữ liệu 2 máy bị lệch: chọn giữ bản nào trong Cài đặt.'
            : s.state === 'remote'
              ? 'Có dữ liệu mới hơn từ máy khác.'
              : s.state === 'auth'
                ? 'Đăng nhập Google để đồng bộ đã hết hạn.'
                : s.state === 'offline' || s.state === 'missing'
                  ? 'Chưa đồng bộ được (mất mạng / không thấy thư mục): đang dùng dữ liệu trên máy.'
                  : s.note,
        ),
      )
      .catch(() => {});
  }, []);
  /** Data arrived from the other machine: good news, shown briefly. Every other message is a problem and stays. */
  const syncOk = syncMsg.startsWith('Đã tải dữ liệu');
  useEffect(() => {
    if (!syncOk) return;
    const t = setTimeout(() => setSyncMsg(''), 8000);
    return () => clearTimeout(t);
  }, [syncOk]);
  const refresh = useCallback(() => {
    api.stats().then(setStats).catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 60_000);
    const onFocus = () => refresh();
    const onHash = () => !location.hash.startsWith('#quick') && setPage((location.hash.slice(1) as Page) || 'today');
    window.addEventListener('focus', onFocus);
    window.addEventListener('hashchange', onHash);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('hashchange', onHash);
    };
  }, [refresh]);

  const go = (p: Page) => {
    setPage(p);
    location.hash = p;
    refresh();
  };

  const nav: { id: Page; label: string; icon: typeof Home; count?: number }[] = [
    { id: 'today', label: 'Hôm nay', icon: Home },
    { id: 'learn', label: 'Học từ mới', icon: BookOpen, count: stats?.newRemaining },
    { id: 'review', label: 'Ôn tập', icon: RotateCcw, count: stats?.dueNow },
    { id: 'speak', label: 'Luyện nói', icon: Mic },
    { id: 'translate', label: 'Luyện dịch', icon: Languages },
    { id: 'talk', label: 'Hội thoại', icon: MessagesSquare },
    { id: 'lessons', label: 'Bài học', icon: GraduationCap },
    { id: 'mistakes', label: 'Sổ lỗi', icon: NotebookPen },
    { id: 'mine', label: 'Đào từ', icon: Pickaxe },
    { id: 'bank', label: 'Ngân hàng từ', icon: Library },
    { id: 'stats', label: 'Thống kê', icon: ChartColumn },
    { id: 'settings', label: 'Cài đặt', icon: Settings },
  ];

  return (
    <PrefsProvider>
      <LookupProvider key={page}>
        <div className="layout">
          <nav className="side" aria-label="Điều hướng">
            <div className="brand">
              <span className="jp">日本語</span> IT
            </div>
            {nav.map((n) => (
              <button key={n.id} className={`nav ${page === n.id ? 'active' : ''}`} onClick={() => go(n.id)} aria-current={page === n.id ? 'page' : undefined}>
                <n.icon size={18} /> {n.label}
                {!!n.count && <span className="count">{n.count}</span>}
              </button>
            ))}
          </nav>
          <main className="main">
            {syncMsg && page !== 'settings' && (
              <div className={`sync-bar small ${syncOk ? 'done' : 'err'}`} role="status">
                {syncOk ? <CircleCheck size={16} aria-hidden /> : <TriangleAlert size={16} aria-hidden />} {syncMsg}
                {!syncOk && <button type="button" className="btn sm" onClick={() => go('settings')}>Mở Cài đặt</button>}
                <button type="button" className="btn sm ghost" onClick={() => setSyncMsg('')}>Ẩn</button>
              </div>
            )}
            {page === 'today' && <Today stats={stats} go={go} refresh={refresh} />}
            {page === 'learn' && <Learn go={go} refresh={refresh} />}
            {page === 'review' && <Review go={go} refresh={refresh} />}
            {page === 'speak' && <Speak />}
            {page === 'translate' && <Translate />}
            {page === 'talk' && <Talk />}
            {page === 'lessons' && <Lessons />}
            {page === 'mistakes' && <Mistakes refresh={refresh} />}
            {page === 'stats' && <StatsPage />}
            {page === 'mine' && <Mine refresh={refresh} />}
            {page === 'bank' && <Bank refresh={refresh} />}
            {page === 'settings' && <SettingsPage />}
          </main>
        </div>
      </LookupProvider>
    </PrefsProvider>
  );
}

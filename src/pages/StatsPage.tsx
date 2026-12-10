import { Table2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { DayCount, StatsDetail } from '../../shared/types';
import { api } from '../api';

type Tip = { x: number; y: number; value: string; label: string } | null;

function useTip() {
  const [tip, setTip] = useState<Tip>(null);
  const bind = (value: string, label: string) => ({
    tabIndex: 0,
    'aria-label': `${label}: ${value}`,
    onPointerMove: (e: React.PointerEvent) => setTip({ x: e.clientX, y: e.clientY, value, label }),
    onPointerLeave: () => setTip(null),
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      setTip({ x: r.left + r.width / 2, y: r.top, value, label });
    },
    onBlur: () => setTip(null),
  });
  const node = tip && (
    <div className="tip" style={{ left: Math.min(tip.x + 12, window.innerWidth - 200), top: tip.y - 52 }} role="status">
      <b>{tip.value}</b>
      <div>{tip.label}</div>
    </div>
  );
  return { bind, node };
}

const dayLabel = (d: string) => {
  const [, m, dd] = d.split('-');
  return `${Number(dd)}/${Number(m)}`;
};
const weekday = (d: string) => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][new Date(`${d}T12:00:00`).getDay()];

/** Clean even max for the y axis (the middle tick stays a whole number): 4, 6, 8, 10, 20, 40, 60… */
function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 4, 6, 8, 10].map((k) => k * p).find((k) => k >= v && k % 2 === 0)!;
}

function ChartCard({ title, sub, table, children }: { title: string; sub?: string; table: ReactNode; children: ReactNode }) {
  const [showTable, setShowTable] = useState(false);
  return (
    <div className="card">
      <div className="chart-head">
        <h2>{title}</h2>
        {sub && <span className="small muted">{sub}</span>}
        <span className="spacer" />
        <button className="btn sm ghost" onClick={() => setShowTable((v) => !v)} aria-pressed={showTable}>
          <Table2 size={14} /> {showTable ? 'Xem biểu đồ' : 'Xem bảng'}
        </button>
      </div>
      {showTable ? <div className="map-table" style={{ maxHeight: 260 }}>{table}</div> : children}
    </div>
  );
}

function Columns({ data, unit }: { data: { key: string; label: string; value: number }[]; unit: string }) {
  const { bind, node } = useTip();
  const max = niceMax(Math.max(1, ...data.map((d) => d.value)));
  const ticks = [0, max / 2, max];
  return (
    <div className="chart-body">
      <div className="cols">
        {ticks.map((t) => (
          <div key={t} className="gridline" style={{ bottom: `${(t / max) * 100}%` }}>
            <span>{t}</span>
          </div>
        ))}
        {data.map((d) => (
          <div key={d.key} className="c" {...bind(`${d.value} ${unit}`, d.label)}>
            {d.value > 0 && <i style={{ height: `${(d.value / max) * 100}%` }} />}
          </div>
        ))}
      </div>
      <div className="axis">
        <span>{data[0]?.label}</span>
        <span>{data[Math.floor(data.length / 2)]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
      {node}
    </div>
  );
}

function Heatmap({ days }: { days: DayCount[] }) {
  const { bind, node } = useTip();
  const max = Math.max(1, ...days.map((d) => d.reviews));
  const lvl = (n: number) => (n === 0 ? '' : n <= max * 0.25 ? 'l1' : n <= max * 0.5 ? 'l2' : n <= max * 0.75 ? 'l3' : 'l4');
  // columns are weeks starting Monday
  const first = (new Date(`${days[0].day}T12:00:00`).getDay() + 6) % 7;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 6, flexWrap: 'nowrap' }}>
        <div className="heat" aria-hidden style={{ gridTemplateRows: 'repeat(7, 14px)' }}>
          {['T2', '', 'T4', '', 'T6', '', 'CN'].map((t, i) => (
            <span key={i} className="small muted" style={{ fontSize: 12, lineHeight: '14px', width: 22 }}>{t}</span>
          ))}
        </div>
        <div className="heat" role="list" aria-label="Lượt ôn mỗi ngày">
          {Array.from({ length: first }, (_, i) => <span key={`p${i}`} className="h pad" />)}
          {days.map((d) => (
            <span key={d.day} role="listitem" className={`h ${lvl(d.reviews)}`} {...bind(`${d.reviews} lượt ôn`, `${weekday(d.day)} ${dayLabel(d.day)}${d.newWords ? ` · ${d.newWords} từ mới` : ''}${d.speak ? ` · nói ${d.speak} câu` : ''}`)} />
          ))}
        </div>
      </div>
      <div className="legend">
        <span>Ít</span>
        <span><span className="sw" style={{ background: 'var(--surface-2)', boxShadow: 'inset 0 0 0 1px var(--border)' }} />0</span>
        {['--seq-1', '--seq-2', '--seq-3', '--seq-4'].map((v, i) => (
          <span key={v}><span className="sw" style={{ background: `var(${v})` }} />≤{Math.ceil((max * (i + 1)) / 4)}</span>
        ))}
        <span>Nhiều</span>
      </div>
      {node}
    </div>
  );
}

function Maturity({ cards }: { cards: StatsDetail['cards'] }) {
  const { bind, node } = useTip();
  const parts = [
    { k: 'new', label: 'Chưa học', v: cards.new, c: '--ord-1' },
    { k: 'learning', label: 'Đang học', v: cards.learning, c: '--ord-2' },
    { k: 'young', label: 'Đã nhớ (< 21 ngày)', v: cards.young, c: '--ord-3' },
    { k: 'mature', label: 'Nhớ lâu (≥ 21 ngày)', v: cards.mature, c: '--ord-4' },
  ];
  const total = parts.reduce((a, p) => a + p.v, 0);
  if (!total) return <div className="small muted">Chưa có thẻ.</div>;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="segbar">
        {parts.filter((p) => p.v).map((p) => (
          <span key={p.k} style={{ flex: p.v, background: `var(${p.c})` }} {...bind(`${p.v} thẻ (${Math.round((p.v / total) * 100)}%)`, p.label)} />
        ))}
      </div>
      <div className="legend">
        {parts.map((p) => (
          <span key={p.k}>
            <span className="sw" style={{ background: `var(${p.c})` }} />
            {p.label} <b style={{ color: 'var(--text)' }}>{p.v}</b>
          </span>
        ))}
      </div>
      {node}
    </div>
  );
}

const Kpi = ({ v, l }: { v: ReactNode; l: string }) => (
  <div className="stat">
    <div className="v">{v}</div>
    <div className="l">{l}</div>
  </div>
);

export function StatsPage() {
  const [s, setS] = useState<StatsDetail | null>(null);
  useEffect(() => {
    api.statsDetail().then(setS).catch(() => {});
  }, []);
  if (!s) return null;
  const last30 = s.days.slice(-30);
  const pct = (v: number | null) => (v === null ? '—' : `${v}%`);
  const num = (v: number | null) => (v === null ? '—' : v);
  const learned30 = last30.reduce((a, d) => a + d.newWords, 0);
  const reviews30 = last30.reduce((a, d) => a + d.reviews, 0);

  return (
    <div className="page stack">
      <h1 style={{ margin: 0 }}>Thống kê</h1>
      <div className="kpis">
        <Kpi v={pct(s.retention30)} l="Tỉ lệ nhớ khi ôn (30 ngày)" />
        <Kpi v={reviews30} l={`Lượt ôn 30 ngày · tổng ${s.reviewsTotal}`} />
        <Kpi v={learned30} l="Từ mới 30 ngày" />
        <Kpi v={s.cards.mature} l="Thẻ nhớ lâu (≥ 21 ngày)" />
        <Kpi v={num(s.speakAvg30)} l={`Điểm nói TB · ${s.speakCount30} lần (30 ngày)`} />
        <Kpi v={num(s.writeAvg30)} l={`Điểm viết TB · ${s.writeCount30} câu (30 ngày)`} />
        <Kpi v={s.roleplays} l="Buổi đóng vai" />
        <Kpi v={s.mistakesOpen} l="Lỗi chưa sửa" />
      </div>

      <ChartCard
        title="Lịch học"
        sub={`${s.days.length} ngày gần nhất · lượt ôn mỗi ngày`}
        table={
          <table>
            <thead><tr><th>Ngày</th><th>Lượt ôn</th><th>Quên</th><th>Từ mới</th><th>Câu nói</th></tr></thead>
            <tbody>
              {[...s.days].reverse().filter((d) => d.reviews || d.newWords || d.speak).map((d) => (
                <tr key={d.day}><td>{weekday(d.day)} {dayLabel(d.day)}</td><td>{d.reviews}</td><td>{d.again}</td><td>{d.newWords}</td><td>{d.speak}</td></tr>
              ))}
            </tbody>
          </table>
        }
      >
        <Heatmap days={s.days} />
      </ChartCard>

      <ChartCard
        title="Lượt ôn 30 ngày"
        table={
          <table>
            <thead><tr><th>Ngày</th><th>Lượt ôn</th><th>Quên</th></tr></thead>
            <tbody>{[...last30].reverse().map((d) => <tr key={d.day}><td>{dayLabel(d.day)}</td><td>{d.reviews}</td><td>{d.again}</td></tr>)}</tbody>
          </table>
        }
      >
        <Columns unit="lượt ôn" data={last30.map((d) => ({ key: d.day, label: `${weekday(d.day)} ${dayLabel(d.day)}`, value: d.reviews }))} />
      </ChartCard>

      <ChartCard
        title="Thẻ đến hạn 14 ngày tới"
        sub="Hôm nay gồm cả thẻ quá hạn"
        table={
          <table>
            <thead><tr><th>Ngày</th><th>Thẻ đến hạn</th></tr></thead>
            <tbody>{s.forecast.map((d) => <tr key={d.day}><td>{dayLabel(d.day)}</td><td>{d.due}</td></tr>)}</tbody>
          </table>
        }
      >
        <Columns unit="thẻ" data={s.forecast.map((d, i) => ({ key: d.day, label: i === 0 ? 'Hôm nay' : `${weekday(d.day)} ${dayLabel(d.day)}`, value: d.due }))} />
      </ChartCard>

      <ChartCard
        title="Độ chín của thẻ"
        table={
          <table>
            <thead><tr><th>Nhóm</th><th>Số thẻ</th></tr></thead>
            <tbody>
              <tr><td>Chưa học</td><td>{s.cards.new}</td></tr>
              <tr><td>Đang học</td><td>{s.cards.learning}</td></tr>
              <tr><td>Đã nhớ (&lt; 21 ngày)</td><td>{s.cards.young}</td></tr>
              <tr><td>Nhớ lâu (≥ 21 ngày)</td><td>{s.cards.mature}</td></tr>
            </tbody>
          </table>
        }
      >
        <Maturity cards={s.cards} />
      </ChartCard>
    </div>
  );
}

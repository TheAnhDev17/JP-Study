import { Volume2 } from 'lucide-react';
import { useState } from 'react';
import { SyncCard } from '../components/SyncCard';
import { usePrefs } from '../prefs';

function HotkeyInput({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return (
    <div className="row">
      <input type="text" value={v} onChange={(e) => setV(e.target.value)} style={{ width: 200 }} aria-label="Phím tắt" />
      <button type="button" className="btn" onClick={() => onSave(v.trim())} disabled={v.trim() === value}>Lưu</button>
      <span className="small muted">Áp dụng trong vòng 1 phút.</span>
    </div>
  );
}

export function SettingsPage() {
  const { settings: s, update, voices, speak } = usePrefs();
  if (!s) return null;
  return (
    <div className="page stack">
      <h1>Cài đặt</h1>
      <div className="card">
        <label className="field">
          <span>Số từ mới mỗi ngày<div className="hint">Mỗi từ tạo tối đa 3 thẻ: nghĩa, điền vào câu, viết câu</div></span>
          <input type="number" min={0} max={50} value={s.newPerDay} onChange={(e) => update({ newPerDay: Number(e.target.value) })} style={{ width: 100 }} />
        </label>
        <label className="field">
          <span>Luyện viết câu<div className="hint">Thẻ “Viết câu”: dịch câu ví dụ sang tiếng Nhật, AI chấm. Bắt đầu từ ngày hôm sau khi học từ.</div></span>
          <input type="checkbox" checked={s.practiceWrite} onChange={(e) => update({ practiceWrite: e.target.checked })} style={{ width: 20, height: 20 }} />
        </label>
        <label className="field">
          <span>Giờ nhắc học<div className="hint">Thông báo Windows khi còn bài; để trống = tắt</div></span>
          <input type="time" value={s.reminderTime} onChange={(e) => update({ reminderTime: e.target.value })} style={{ width: 140 }} />
        </label>
        <label className="field">
          <span>Ngày mới bắt đầu lúc<div className="hint">Học sau nửa đêm vẫn tính cho hôm trước</div></span>
          <select value={s.dayStartHour} onChange={(e) => update({ dayStartHour: Number(e.target.value) })} style={{ width: 140 }}>
            {Array.from({ length: 13 }, (_, h) => (
              <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Furigana</span>
          <select value={s.furigana} onChange={(e) => update({ furigana: e.target.value as typeof s.furigana })} style={{ width: 260 }}>
            <option value="unknown">Chỉ hiện với từ chưa thuộc</option>
            <option value="all">Luôn hiện</option>
            <option value="none">Ẩn</option>
          </select>
        </label>
        <label className="field">
          <span>Giọng đọc</span>
          <div className="row">
            <select value={s.voice} onChange={(e) => update({ voice: e.target.value })} style={{ width: 300 }}>
              <option value="">Mặc định{voices[0] ? ` (${voices[0].name})` : ''}</option>
              {voices.map((v) => (
                <option key={v.name} value={v.name}>{v.name}</option>
              ))}
            </select>
            <button type="button" className="btn" onClick={() => speak('影響範囲を洗い出してから、修正方針を決めましょう。')}>
              <Volume2 size={16} /> Nghe thử
            </button>
          </div>
        </label>
        <label className="field">
          <span>Tốc độ đọc: {s.rate.toFixed(2)}</span>
          <input type="range" min={0.5} max={1.5} step={0.05} value={s.rate} onChange={(e) => update({ rate: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span>Giữ lịch sử làm bài<div className="hint">Bài học › Lịch sử và Xem lại bài đã dịch. Không ảnh hưởng thẻ ôn tập, Sổ lỗi, Thống kê.</div></span>
          <select
            value={s.historyDays}
            onChange={(e) => {
              const d = Number(e.target.value);
              if (d && !confirm(`Xoá hẳn lịch sử làm bài cũ hơn ${d} ngày và tự xoá tiếp về sau?`)) return;
              update({ historyDays: d });
            }}
            style={{ width: 260 }}
          >
            <option value={0}>Giữ tất cả</option>
            <option value={30}>Tự xoá sau 30 ngày</option>
            <option value={90}>Tự xoá sau 90 ngày</option>
            <option value={365}>Tự xoá sau 1 năm</option>
          </select>
        </label>
        <label className="field">
          <span>Phím tắt tra mọi nơi<div className="hint">Copy chữ Nhật ở bất kỳ app nào rồi bấm phím này. Dạng Control+Alt+J</div></span>
          <HotkeyInput value={s.hotkey} onSave={(v) => update({ hotkey: v })} />
        </label>
        {!voices.length && <div className="err small">Không thấy giọng đọc tiếng Nhật. Cài “Japanese” trong Windows Settings › Time &amp; language › Speech.</div>}
      </div>
      <SyncCard />
      <div className="card small muted settings-note">
        AI (giải thích từ / cụm) dùng Claude Code CLI đã đăng nhập trên máy (<code>claude -p</code>, model haiku). Kết quả được lưu lại nên tra lần sau không gọi lại.
        Dữ liệu nằm ở thư mục <code>data/</code> của app (bản cài: <code>%APPDATA%\jp-study-app\data</code>). Sao lưu bằng cách copy thư mục này.
      </div>
    </div>
  );
}

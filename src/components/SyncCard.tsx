import { CircleAlert, CircleCheck, Cloud, CloudUpload, FolderSync, LogIn, RefreshCw, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SyncState, SyncStatus } from '../../shared/types';
import { api } from '../api';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('vi-VN') : '—');

const STATE: Record<SyncState, { tone: 'ok' | 'warn' | 'bad'; text: string }> = {
  off: { tone: 'warn', text: 'Chưa bật' },
  missing: { tone: 'bad', text: 'Không thấy thư mục đồng bộ (Google Drive for desktop chưa chạy hoặc ổ đĩa đổi tên)' },
  offline: { tone: 'bad', text: 'Không kết nối được Google Drive: đang dùng dữ liệu trên máy, có mạng sẽ đồng bộ lại' },
  auth: { tone: 'bad', text: 'Đăng nhập Google hết hạn hoặc bị thu hồi: đăng nhập lại bên dưới' },
  ok: { tone: 'ok', text: 'Đã đồng bộ' },
  pending: { tone: 'warn', text: 'Máy này có thay đổi chưa đẩy lên (tự đẩy mỗi 5 phút và khi thoát app)' },
  remote: { tone: 'warn', text: 'Bản dùng chung mới hơn (từ máy khác)' },
  conflict: { tone: 'bad', text: 'Cả hai máy cùng có thay đổi từ lần đồng bộ trước: chọn giữ bản nào' },
};

function GoogleLogin({ s, onDone }: { s: SyncStatus; onDone: (s: SyncStatus) => void }) {
  const [id, setId] = useState(s.google?.clientId ?? '');
  const [secret, setSecret] = useState('');
  const [wait, setWait] = useState(false);
  const [err, setErr] = useState('');
  const timer = useRef<number>(0);
  useEffect(() => () => window.clearInterval(timer.current), []);

  const login = async () => {
    setErr('');
    try {
      const { url } = await api.syncGoogleAuth(id, secret);
      window.open(url, '_blank');
      setWait(true);
      const until = Date.now() + 5 * 60_000;
      window.clearInterval(timer.current);
      timer.current = window.setInterval(async () => {
        const r = await api.sync().catch(() => null);
        if (r?.mode === 'gdrive' && r.google?.connected && r.state !== 'auth') {
          window.clearInterval(timer.current);
          setWait(false);
          onDone(r);
        } else if (Date.now() > until) {
          window.clearInterval(timer.current);
          setWait(false);
          setErr('Chưa thấy đăng nhập xong. Thử lại.');
        }
      }, 2000);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="stack">
      <details className="small">
        <summary>Cách lấy Client ID (làm một lần, khoảng 10 phút)</summary>
        <ol className="sync-steps">
          <li>
            Mở <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">Google Cloud Console</a> bằng tài khoản Google cá nhân, tạo project (vd “JP Study”).
          </li>
          <li>
            Bật <a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noreferrer">Google Drive API</a> cho project đó.
          </li>
          <li>
            Vào <a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noreferrer">Google Auth Platform</a>: Get started, Audience = External, điền tên app và email.
            Sau đó ở mục Audience bấm <b>Publish app</b> (In production): để chế độ Testing thì 7 ngày phải đăng nhập lại.
          </li>
          <li>
            <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">Clients</a> › Create client › Application type = <b>Desktop app</b> › copy Client ID và Client secret.
          </li>
          <li>Dán vào đây trên <b>cả 2 máy, cùng một Client ID</b> (dữ liệu nằm trong vùng riêng của Client ID đó trên Drive).</li>
          <li>Khi Google báo “Google hasn’t verified this app”: bấm Advanced › Go to … (app do chính bạn tạo).</li>
        </ol>
      </details>
      <label className="field compact">
        <span>Client ID</span>
        <input type="text" value={id} onChange={(e) => setId(e.target.value)} placeholder="…apps.googleusercontent.com" autoComplete="off" spellCheck={false} />
      </label>
      <label className="field compact">
        <span>Client secret</span>
        <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="GOCSPX-…" autoComplete="off" />
      </label>
      <div className="row">
        <button type="button" className="btn primary" disabled={!id.trim() || !secret.trim() || wait} onClick={login}>
          <LogIn size={16} aria-hidden /> Đăng nhập Google
        </button>
        {wait && <span className="small muted" role="status">Đang chờ bạn cho phép trong trình duyệt…</span>}
      </div>
      <div className="small muted">App chỉ xin quyền vùng dữ liệu riêng của nó trên Drive, không đọc được file khác của bạn.</div>
      {err && <div className="err small">{err}</div>}
    </div>
  );
}

function FolderPick({ s, onDone }: { s: SyncStatus; onDone: (s: SyncStatus) => void }) {
  const [folder, setFolder] = useState(s.folder ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setErr('');
    setBusy(true);
    try {
      onDone(await api.syncFolder(folder));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <div className="small muted">
        Dùng khi máy đã cài Google Drive for desktop (hoặc OneDrive…): app chép dữ liệu vào thư mục con <code>JP Study Sync</code>, phần mềm đó tự đưa lên mạng.
      </div>
      <div className="row">
        <input type="text" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="G:\My Drive" aria-label="Thư mục đồng bộ" style={{ flex: 1 }} />
        <button type="button" className="btn primary" disabled={!folder.trim() || busy} onClick={save}>Bật đồng bộ</button>
      </div>
      {s.suggestions.length > 0 && (
        <div className="row small">
          <span className="muted">Tìm thấy:</span>
          {s.suggestions.map((f) => (
            <button key={f} type="button" className="btn sm" onClick={() => setFolder(f)}>{f}</button>
          ))}
        </div>
      )}
      {err && <div className="err small">{err}</div>}
    </div>
  );
}

export function SyncCard() {
  const [s, setS] = useState<SyncStatus | null>(null);
  const [via, setVia] = useState<'gdrive' | 'folder'>('gdrive');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const run = async (label: string, f: () => Promise<SyncStatus | void>) => {
    setBusy(label);
    setErr('');
    try {
      const r = await f();
      if (r) setS(r);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy((b) => (b === 'restart' ? b : ''));
    }
  };
  useEffect(() => {
    void run('load', api.sync);
  }, []);

  const pull = (msg: string) =>
    window.confirm(msg) &&
    run('pull', async () => {
      await api.syncPull();
      setBusy('restart');
    });

  if (!s) return <div className="card small muted">{err || 'Đang kiểm tra đồng bộ…'}</div>;
  const st = STATE[s.state];
  const Icon = st.tone === 'ok' ? CircleCheck : st.tone === 'bad' ? TriangleAlert : CircleAlert;
  const remoteLabel = s.remote ? `${s.remote.device}, lúc ${when(s.remote.savedAt)}` : '';
  const target = s.mode === 'gdrive' ? `Google Drive${s.google?.email ? ` · ${s.google.email}` : ''}` : s.folder;

  return (
    <div className="card stack sync">
      <h2 className="row"><FolderSync size={18} aria-hidden /> Đồng bộ giữa các máy</h2>
      <p className="small muted">
        Đẩy dữ liệu lên khi thoát app và mỗi 5 phút, tự tải bản mới khi mở app. Mỗi lúc chỉ dùng app trên một máy.
      </p>

      {s.mode === null ? (
        <>
          <div className="tabs" role="tablist" aria-label="Nơi lưu bản dùng chung">
            <button type="button" className="tab" role="tab" aria-selected={via === 'gdrive'} onClick={() => setVia('gdrive')}>
              <Cloud size={16} aria-hidden /> Google Drive (online)
            </button>
            <button type="button" className="tab" role="tab" aria-selected={via === 'folder'} onClick={() => setVia('folder')}>
              <FolderSync size={16} aria-hidden /> Thư mục đồng bộ
            </button>
          </div>
          {via === 'gdrive' ? <GoogleLogin s={s} onDone={setS} /> : <FolderPick s={s} onDone={setS} />}
        </>
      ) : (
        <div className="stack">
          <div className={`sync-state ${st.tone}`} role="status">
            <Icon size={18} aria-hidden /> {st.text}
          </div>
          <dl className="sync-meta small">
            <dt>Lưu ở</dt><dd><code>{target}</code></dd>
            <dt>Máy này</dt><dd>{s.device} · đẩy lên lần cuối {when(s.lastPush)} · tải về lần cuối {when(s.lastPull)}</dd>
            <dt>Bản dùng chung</dt><dd>{remoteLabel || (s.state === 'offline' || s.state === 'auth' ? 'không đọc được' : 'chưa có')}</dd>
          </dl>
          {s.state === 'auth' && s.mode === 'gdrive' && <GoogleLogin s={s} onDone={setS} />}
          <div className="row">
            {s.state === 'conflict' && (
              <>
                <button type="button" className="btn" disabled={!!busy} onClick={() => pull(`Thay dữ liệu máy này bằng bản dùng chung (${remoteLabel})?\nThay đổi chưa đồng bộ của máy này sẽ mất (bản cũ giữ ở data/app.before-sync.db).`)}>
                  Dùng bản dùng chung
                </button>
                <button type="button" className="btn" disabled={!!busy} onClick={() => window.confirm(`Ghi đè bản dùng chung (${remoteLabel}) bằng dữ liệu máy này?`) && run('push', () => api.syncPush(true))}>
                  Giữ bản máy này
                </button>
              </>
            )}
            {s.state === 'remote' && (
              <button type="button" className="btn primary" disabled={!!busy} onClick={() => pull(`Tải bản dùng chung (${remoteLabel}) về máy này? App sẽ tự tải lại.`)}>
                Tải bản mới
              </button>
            )}
            {(s.state === 'pending' || s.state === 'ok') && (
              <button type="button" className="btn" disabled={!!busy || s.state === 'ok'} onClick={() => run('push', () => api.syncPush())}>
                <CloudUpload size={16} aria-hidden /> Đẩy lên ngay
              </button>
            )}
            <button type="button" className="btn" disabled={!!busy} onClick={() => run('load', api.sync)}>
              <RefreshCw size={16} aria-hidden /> Kiểm tra lại
            </button>
            <button
              type="button"
              className="btn"
              disabled={!!busy}
              onClick={() =>
                window.confirm('Tắt đồng bộ trên máy này? Bản dùng chung vẫn giữ nguyên.') &&
                run('off', () => (s.mode === 'gdrive' ? api.syncDisconnect() : api.syncFolder(null)))
              }
            >
              {s.mode === 'gdrive' ? 'Ngắt kết nối' : 'Tắt đồng bộ'}
            </button>
          </div>
        </div>
      )}
      {busy === 'restart' && <div className="small muted" role="status">Đang tải dữ liệu về, app sẽ tự tải lại…</div>}
      {(busy === 'push' || busy === 'pull' || busy === 'off') && <div className="small muted" role="status">Đang xử lý…</div>}
      {s.note && s.state !== 'offline' && s.state !== 'auth' && s.state !== 'missing' && <div className="small muted">{s.note}</div>}
      {err && <div className="err small">{err}</div>}
    </div>
  );
}

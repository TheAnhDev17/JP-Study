const { app, BrowserWindow, Menu, Notification, Tray, clipboard, globalShortcut, nativeImage, screen, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
/**
 * Dev: system `node`, data in ./data.
 * Installed app: bundled node.exe (same version as the one that built better-sqlite3), data in %APPDATA%/JP Study/data,
 * seeded on first run from the snapshot packed into the installer.
 */
const PACKAGED = app.isPackaged;
const NODE = PACKAGED ? path.join(process.resourcesPath, 'node', process.platform === 'win32' ? 'node.exe' : 'node') : 'node';
const DATA = PACKAGED ? path.join(app.getPath('userData'), 'data') : path.join(ROOT, 'data');

function seedData() {
  if (!PACKAGED || fs.existsSync(path.join(DATA, 'app.db'))) return;
  const seed = path.join(process.resourcesPath, 'seed', 'app.db');
  fs.mkdirSync(DATA, { recursive: true });
  if (fs.existsSync(seed)) fs.copyFileSync(seed, path.join(DATA, 'app.db'));
}
const PORT = 47331;
const ORIGIN = `http://127.0.0.1:${PORT}`;
let win = null;
let tray = null;
let server = null;
let quitting = false;
let lastReminderDay = '';
let quickWin = null;
let hotkey = ''; // registered accelerator
let hotkeyWanted = ''; // last value from settings (tried once, even if it failed)

/** The API runs on plain Node (same ABI as better-sqlite3 built by npm, no electron-rebuild). */
function startServer() {
  seedData();
  return new Promise((resolve, reject) => {
    server = spawn(NODE, [path.join(__dirname, 'build', 'server.mjs'), '--port', String(PORT), '--data', DATA, '--static', path.join(ROOT, 'dist')], {
      cwd: ROOT,
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
      windowsHide: true,
    });
    const timer = setTimeout(() => reject(new Error('API không khởi động được trong 2 phút.')), 120_000); // may download the synced DB first
    server.on('message', (m) => {
      if (m && m.ready) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.on('exit', (code) => {
      clearTimeout(timer);
      if (code === RESTART_CODE && !quitting) return void restartServer();
      if (!quitting) reject(new Error(`API dừng (mã ${code}). Cổng ${PORT} có thể đang bị dùng.`));
    });
    server.on('error', reject);
  });
}

/** The API exits with RESTART_CODE to swap in the synced DB (pull happens at its startup). */
const RESTART_CODE = 75;
async function restartServer() {
  try {
    await startServer();
    for (const w of [win, quickWin]) if (w && !w.isDestroyed()) w.reload();
  } catch (e) {
    const { dialog } = require('electron');
    dialog.showErrorBox('JP Study', String(e.message || e));
  }
}

/**
 * Newer shared copy and nothing unpushed here → pull it and reload the windows, without asking.
 * Runs when the window is shown / focused and every 5 minutes (also while hidden in the tray).
 */
const AUTO_GAP = 60_000;
const AUTO_RETRY = 10 * 60_000; // same shared copy that failed to load: do not restart the API in a loop
let autoBusy = false;
let autoAt = Date.now(); // the API has just synced at startup
let autoTried = { savedAt: '', at: 0 };
async function autoPull() {
  if (autoBusy || quitting || Date.now() - autoAt < AUTO_GAP) return;
  autoBusy = true;
  autoAt = Date.now();
  try {
    const s = await fetchJson('/sync');
    if (s.state !== 'remote') return;
    if (s.remote.savedAt === autoTried.savedAt && Date.now() - autoTried.at < AUTO_RETRY) return;
    if (await isTyping()) return;
    autoTried = { savedAt: s.remote.savedAt, at: Date.now() };
    await fetch(`${ORIGIN}/api/sync/pull-auto`, { method: 'POST' });
  } catch {
    /* offline / API restarting: next trigger retries */
  } finally {
    autoBusy = false;
  }
}

/** A visible page with typed text would lose it on reload. */
async function isTyping() {
  if (!win || win.isDestroyed() || !win.isVisible()) return false;
  return win.webContents
    .executeJavaScript(
      `location.hash !== '#settings' && [...document.querySelectorAll('textarea, input:not([type]), input[type=text]')].some((e) => !e.readOnly && e.value.trim() !== '')`,
    )
    .catch(() => false);
}

/** Push unsynced changes before quitting (bounded, so quitting never hangs). */
async function pushBeforeQuit() {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 45_000); // Google Drive upload
  try {
    await fetch(`${ORIGIN}/api/sync/push`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', signal: ctl.signal });
  } catch {
    /* sync off / API down: nothing to push */
  } finally {
    clearTimeout(t);
  }
}

function showWindow(hash) {
  if (!win || win.isDestroyed()) {
    win = new BrowserWindow({
      width: 1180,
      height: 860,
      minWidth: 860,
      minHeight: 600,
      title: 'JP Study',
      icon: path.join(__dirname, 'icon.png'),
      backgroundColor: '#f6f7f9',
      show: false,
      autoHideMenuBar: true,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    win.on('close', (e) => {
      if (!quitting) {
        e.preventDefault();
        win.hide(); // keep running in the tray for reminders
      }
    });
    win.on('show', autoPull);
    win.on('focus', autoPull);
    win.once('ready-to-show', () => win.show());
    win.loadURL(`${ORIGIN}/${hash ? `#${hash}` : ''}`);
  } else {
    if (hash) win.webContents.executeJavaScript(`location.hash = ${JSON.stringify(hash)};`).catch(() => {});
    win.show();
    win.focus();
  }
}

/** Lookup-anywhere: copied text → small always-on-top window near the cursor. */
function showQuick() {
  const text = clipboard.readText().trim().slice(0, 600);
  if (!/[\u3040-\u30ff\u3400-\u9fff]/.test(text)) {
    new Notification({ title: 'JP Study', body: 'Clipboard chưa có chữ Nhật — bôi đen rồi Ctrl+C trước khi bấm phím tắt.' }).show();
    return;
  }
  const url = `${ORIGIN}/#quick=${encodeURIComponent(text)}`;
  const p = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(p).workArea;
  const W = 480;
  const H = 560;
  const x = Math.min(Math.max(area.x, p.x + 12), area.x + area.width - W);
  const y = Math.min(Math.max(area.y, p.y + 12), area.y + area.height - H);
  if (!quickWin || quickWin.isDestroyed()) {
    quickWin = new BrowserWindow({
      width: W,
      height: H,
      x,
      y,
      title: 'Tra nhanh — JP Study',
      icon: path.join(__dirname, 'icon.png'),
      alwaysOnTop: true,
      skipTaskbar: true,
      minimizable: false,
      maximizable: false,
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      show: false,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    quickWin.on('blur', () => quickWin && !quickWin.isDestroyed() && !quickWin.webContents.isDevToolsOpened() && quickWin.hide());
    quickWin.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') quickWin.hide();
    });
    quickWin.once('ready-to-show', () => quickWin.show());
    quickWin.loadURL(url);
  } else {
    quickWin.setBounds({ x, y, width: W, height: H });
    quickWin.loadURL(url);
    quickWin.show();
    quickWin.focus();
  }
}

function applyHotkey(accel) {
  hotkeyWanted = accel;
  if (!accel || accel === hotkey) return;
  if (hotkey) globalShortcut.unregister(hotkey);
  let ok = false;
  try {
    ok = globalShortcut.register(accel, showQuick);
  } catch {
    ok = false;
  }
  if (!ok) new Notification({ title: 'JP Study', body: `Không đăng ký được phím tắt ${accel} (đang bị app khác dùng?). Đổi trong Cài đặt.` }).show();
  hotkey = ok ? accel : '';
}

async function fetchJson(p) {
  const r = await fetch(`${ORIGIN}/api${p}`);
  return r.json();
}

function localDay(d, startHour) {
  const x = new Date(d.getTime() - startHour * 3600_000);
  return `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`;
}

/** Once a day at the reminder time: notify if there is something to study. Also updates the tray tooltip. */
async function tick() {
  try {
    const [s, st] = await Promise.all([fetchJson('/settings'), fetchJson('/stats')]);
    if (s.hotkey !== hotkeyWanted) applyHotkey(s.hotkey);
    const todo = st.dueToday + st.newRemaining;
    tray?.setToolTip(todo ? `JP Study — ${st.dueNow} thẻ cần ôn, ${st.newRemaining} từ mới` : 'JP Study — xong bài hôm nay');
    if (!s.reminderTime || !todo) return;
    const now = new Date();
    const [h, m] = s.reminderTime.split(':').map(Number);
    const at = new Date(now);
    at.setHours(h, m, 0, 0);
    const day = localDay(now, s.dayStartHour);
    if (now >= at && lastReminderDay !== day && Notification.isSupported()) {
      lastReminderDay = day;
      const n = new Notification({
        title: 'Đến giờ học tiếng Nhật',
        body: `${st.dueToday} thẻ cần ôn · ${st.newRemaining} từ mới hôm nay${st.streak ? ` · chuỗi ${st.streak} ngày` : ''}`,
        icon: path.join(__dirname, 'icon.png'),
      });
      n.on('click', () => showWindow(st.dueNow ? 'review' : 'learn'));
      n.show();
    }
  } catch {
    /* API not ready */
  }
}

function buildTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 }));
  const login = () => app.getLoginItemSettings({ path: process.execPath, args: PACKAGED ? [] : [ROOT] }).openAtLogin;
  const menu = () =>
    Menu.buildFromTemplate([
      { label: 'Mở JP Study', click: () => showWindow() },
      { label: 'Ôn tập', click: () => showWindow('review') },
      { label: 'Học từ mới', click: () => showWindow('learn') },
      { label: 'Tra clipboard', click: () => showQuick() },
      { type: 'separator' },
      {
        label: 'Chạy khi khởi động Windows',
        type: 'checkbox',
        checked: login(),
        click: (item) => {
          app.setLoginItemSettings({ openAtLogin: item.checked, path: process.execPath, args: PACKAGED ? ['--hidden'] : [ROOT, '--hidden'] });
          tray.setContextMenu(menu());
        },
      },
      { type: 'separator' },
      { label: 'Thoát', click: () => app.quit() },
    ]);
  tray.setContextMenu(menu());
  tray.on('click', () => showWindow());
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('local.jp-study-app');
  app.on('second-instance', () => showWindow());
  app.whenReady().then(async () => {
    try {
      await startServer();
    } catch (e) {
      const { dialog } = require('electron');
      dialog.showErrorBox('JP Study', String(e.message || e));
      quitting = true;
      app.quit();
      return;
    }
    buildTray();
    if (!process.argv.includes('--hidden')) showWindow();
    tick();
    setInterval(tick, 60_000);
    setInterval(autoPull, 5 * 60_000);
  });
  app.on('window-all-closed', () => {
    /* stay in tray */
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  let pushed = false;
  app.on('before-quit', (e) => {
    quitting = true;
    if (!pushed && server && server.exitCode === null) {
      e.preventDefault();
      pushed = true;
      pushBeforeQuit().finally(() => app.quit());
      return;
    }
    server?.kill();
  });
}

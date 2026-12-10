import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SyncState, SyncStatus } from '../shared/types';
import type { DB } from './db';
import { authUrl, driveRemote, exchangeCode, type Fetch, type GoogleCreds, type Meta, pkce, type Remote, revoke, Unavailable } from './gdrive';

/**
 * Whole-DB sync between machines, one machine at a time. The shared copy lives either in Google Drive
 * (REST API, hidden appDataFolder) or in a folder another tool keeps in sync.
 * Push a snapshot (`backup()`) on quit / every 5 min; pull it at startup when this machine has nothing unpushed.
 * Both changed since the last sync → conflict, the user picks. Versions are content hashes;
 * `base` = the version this machine last pushed or pulled.
 */
export const SUB = 'JP Study Sync';
/** Exit code that asks the Electron shell to restart the API (pull happens at startup). */
export const RESTART_CODE = 75;

interface Config {
  mode?: 'folder' | 'gdrive';
  folder?: string;
  google?: GoogleCreds;
  base?: string;
  lastPush?: string;
  lastPull?: string;
  forcePull?: boolean;
}
export interface SyncOptions {
  fetch?: Fetch;
  /** OAuth redirect (this server's root, loopback). */
  redirect?: string;
}

const cfgPath = (dataDir: string) => path.join(dataDir, 'sync.json');
export function readCfg(dataDir: string): Config {
  try {
    const c = JSON.parse(fs.readFileSync(cfgPath(dataDir), 'utf8')) as Config;
    return c.folder && !c.mode ? { ...c, mode: 'folder' } : c;
  } catch {
    return {};
  }
}
function writeCfg(dataDir: string, c: Config) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(cfgPath(dataDir), JSON.stringify(c, null, 2));
}
const isDir = (p: string) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};

function folderRemote(folder: string): Remote {
  const dir = path.join(folder, SUB);
  const need = () => {
    if (!isDir(folder)) throw new Unavailable('missing', `Không thấy thư mục ${folder} (Google Drive for desktop chưa chạy?).`);
  };
  return {
    async meta() {
      need();
      try {
        const m = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')) as Meta;
        return m && typeof m.id === 'string' ? m : null;
      } catch {
        return null;
      }
    },
    async download(to) {
      need();
      fs.copyFileSync(path.join(dir, 'app.db'), to);
    },
    async upload(file, meta) {
      need();
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(file, path.join(dir, 'app.db.part'));
      fs.renameSync(path.join(dir, 'app.db.part'), path.join(dir, 'app.db'));
      fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
    },
  };
}

function remoteOf(cfg: Config, f: Fetch): Remote | null {
  if (cfg.mode === 'folder' && cfg.folder) return folderRemote(cfg.folder);
  if (cfg.mode === 'gdrive' && cfg.google?.refreshToken) return driveRemote(f, cfg.google);
  return null;
}

/** Hash of the DB content; header counters that `backup()` bumps on every copy are ignored. */
export function hashFile(file: string) {
  const b = Buffer.from(fs.readFileSync(file));
  if (b.length >= 100) for (const off of [24, 40, 92]) b.fill(0, off, off + 4);
  return crypto.createHash('sha256').update(b).digest('hex').slice(0, 24);
}

/** Consistent single-file copy of a live DB (WAL included). */
async function snapshot(src: DB | string, out: string) {
  fs.rmSync(out, { force: true });
  if (typeof src === 'string') {
    const db = new Database(src);
    try {
      await db.backup(out);
    } finally {
      db.close();
    }
  } else await src.backup(out);
  return hashFile(out);
}

const stamp = () => new Date().toISOString();
const unavailableNote = (e: unknown) => (e instanceof Unavailable ? `${e.message} Đang dùng dữ liệu trên máy.` : `Đồng bộ lỗi: ${(e as Error).message}`);

/** Before opening the DB: pull the shared copy if this machine has nothing newer. Returns a note for the status. */
export async function syncOnStart(dataDir: string, opts: SyncOptions = {}): Promise<string> {
  const cfg = readCfg(dataDir);
  const remote = remoteOf(cfg, opts.fetch ?? fetch);
  if (!remote) return '';
  try {
    const meta = await remote.meta();
    if (!meta || (meta.id === cfg.base && !cfg.forcePull)) return '';
    const local = path.join(dataDir, 'app.db');
    const tmp = path.join(dataDir, 'sync-local.tmp');
    const localId = fs.existsSync(local) ? await snapshot(local, tmp) : null;
    fs.rmSync(tmp, { force: true });
    if (localId === meta.id) {
      writeCfg(dataDir, { ...cfg, base: meta.id, forcePull: false });
      return '';
    }
    if (!cfg.forcePull && localId !== null && localId !== cfg.base) return ''; // conflict: status() reports it
    return await pull(dataDir, cfg, remote, meta);
  } catch (e) {
    if (cfg.forcePull) writeCfg(dataDir, { ...cfg, forcePull: false });
    return unavailableNote(e);
  }
}

async function pull(dataDir: string, cfg: Config, remote: Remote, meta: Meta): Promise<string> {
  const local = path.join(dataDir, 'app.db');
  const tmp = path.join(dataDir, 'sync-remote.tmp');
  try {
    await remote.download(tmp);
    if (hashFile(tmp) !== meta.id) {
      writeCfg(dataDir, { ...cfg, forcePull: false });
      return 'Bản dùng chung chưa tải về đủ (dữ liệu chưa khớp). Đợi đồng bộ xong rồi mở lại app.';
    }
    if (fs.existsSync(local)) fs.copyFileSync(local, path.join(dataDir, 'app.before-sync.db'));
    for (const f of [local, `${local}-wal`, `${local}-shm`]) fs.rmSync(f, { force: true });
    fs.renameSync(tmp, local);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  writeCfg(dataDir, { ...cfg, base: meta.id, lastPull: stamp(), forcePull: false });
  return `Đã tải dữ liệu từ ${meta.device} (lưu lúc ${new Date(meta.savedAt).toLocaleString('vi-VN')}).`;
}

export interface Sync {
  status(): Promise<SyncStatus>;
  /** Upload when there are local changes and the shared copy is still the one this machine knows. `force` overwrites it. */
  push(force?: boolean): Promise<SyncStatus>;
  setFolder(folder: string | null): Promise<SyncStatus>;
  /** Start Google sign-in: returns the URL to open in the browser. */
  googleAuth(clientId: string, clientSecret: string): { url: string };
  /** OAuth redirect lands here (`/?code=…&state=…`). Returns null when the query is not ours. */
  googleCallback(q: Record<string, unknown>): Promise<string | null>;
  /** Stop syncing on this machine (Drive data stays). */
  disconnect(): Promise<SyncStatus>;
  /** Mark for pull; the caller restarts the API. */
  requestPull(): void;
}

export function createSync(db: DB, dataDir: string, startNote = '', opts: SyncOptions = {}): Sync {
  const f = opts.fetch ?? fetch;
  let note = startNote;
  let pending: { state: string; verifier: string; clientId: string; clientSecret: string; at: number } | null = null;
  let busy: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = busy.then(fn, fn);
    busy = p.catch(() => {});
    return p;
  };
  const tmp = path.join(dataDir, 'sync-push.tmp');

  async function compute() {
    const cfg = readCfg(dataDir);
    const s: SyncStatus = {
      state: 'off',
      mode: cfg.mode && (cfg.mode === 'folder' ? !!cfg.folder : !!cfg.google?.refreshToken) ? cfg.mode : null,
      folder: cfg.folder ?? null,
      google: cfg.google ? { clientId: cfg.google.clientId, email: cfg.google.email ?? null, connected: !!cfg.google.refreshToken } : null,
      device: os.hostname(),
      remote: null,
      lastPush: cfg.lastPush ?? null,
      lastPull: cfg.lastPull ?? null,
      note,
      suggestions: suggestFolders(),
    };
    const remote = remoteOf(cfg, f);
    if (!remote) return { s, cfg, remote, localId: null as string | null };
    let meta: Meta | null;
    try {
      meta = await remote.meta();
    } catch (e) {
      if (!(e instanceof Unavailable)) throw e;
      return { s: { ...s, state: e.state as SyncState, note: e.message }, cfg, remote: null, localId: null };
    }
    const localId = await snapshot(db, tmp);
    let state: SyncState;
    if (!meta) state = 'pending';
    else if (meta.id === localId) state = 'ok';
    else if (meta.id === cfg.base) state = 'pending';
    else if (localId === cfg.base) state = 'remote';
    else state = 'conflict';
    if (state === 'ok' && cfg.base !== localId) writeCfg(dataDir, { ...cfg, base: localId });
    return { s: { ...s, state, remote: meta ? { device: meta.device, savedAt: meta.savedAt } : null }, cfg: readCfg(dataDir), remote, localId };
  }

  async function status() {
    try {
      return (await compute()).s;
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }

  async function doPush(force: boolean): Promise<SyncStatus> {
    try {
      const { s, cfg, remote, localId } = await compute();
      if (!remote || !localId) return s;
      if (s.state !== 'pending' && !(force && (s.state === 'conflict' || s.state === 'remote'))) return s;
      const meta: Meta = { id: localId, device: os.hostname(), savedAt: stamp() };
      try {
        await remote.upload(tmp, meta);
      } catch (e) {
        if (e instanceof Unavailable) return { ...s, state: e.state, note: e.message };
        throw e;
      }
      writeCfg(dataDir, { ...cfg, base: localId, lastPush: meta.savedAt });
      note = '';
      return { ...s, state: 'ok', remote: { device: meta.device, savedAt: meta.savedAt }, lastPush: meta.savedAt, note };
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }

  /** After switching the shared copy: nothing there yet → push; otherwise status() decides (conflict if both have data). */
  async function afterSwitch() {
    const s = await status();
    return s.state === 'pending' ? doPush(false) : s;
  }

  return {
    status: () => serial(status),
    push: (force = false) => serial(() => doPush(force)),
    setFolder: (folder) =>
      serial(async () => {
        const cfg = readCfg(dataDir);
        if (!folder) {
          writeCfg(dataDir, { google: cfg.google && { clientId: cfg.google.clientId, clientSecret: cfg.google.clientSecret } });
          note = '';
          return status();
        }
        const dir = path.resolve(folder.trim());
        if (!isDir(dir)) throw new Error(`Không thấy thư mục: ${dir}`);
        const same = cfg.mode === 'folder' && cfg.folder === dir;
        writeCfg(dataDir, same ? cfg : { mode: 'folder', folder: dir, google: cfg.google && { clientId: cfg.google.clientId, clientSecret: cfg.google.clientSecret } });
        note = '';
        return afterSwitch();
      }),
    googleAuth(clientId, clientSecret) {
      clientId = clientId.trim();
      clientSecret = clientSecret.trim();
      if (!/\.apps\.googleusercontent\.com$/.test(clientId)) throw new Error('Client ID phải có dạng …apps.googleusercontent.com');
      if (!clientSecret) throw new Error('Thiếu Client secret.');
      if (!opts.redirect) throw new Error('Server chưa có địa chỉ nhận đăng nhập.');
      const p = pkce();
      pending = { state: p.state, verifier: p.verifier, clientId, clientSecret, at: Date.now() };
      return { url: authUrl(clientId, opts.redirect, p.state, p.challenge) };
    },
    async googleCallback(q) {
      if (!pending || q.state !== pending.state) return null;
      const p = pending;
      pending = null;
      if (Date.now() - p.at > 15 * 60_000) return page(false, 'Phiên đăng nhập đã quá 15 phút. Bấm “Đăng nhập Google” lại trong app.');
      if (typeof q.error === 'string') return page(false, q.error === 'access_denied' ? 'Bạn đã từ chối cấp quyền.' : `Google báo lỗi: ${q.error}`);
      if (typeof q.code !== 'string') return null;
      try {
        const creds = { clientId: p.clientId, clientSecret: p.clientSecret };
        const tok = await exchangeCode(f, creds, q.code, p.verifier, opts.redirect!);
        await serial(async () => {
          const cfg = readCfg(dataDir);
          const same = cfg.mode === 'gdrive' && cfg.google?.clientId === p.clientId; // re-login → keep sync history
          writeCfg(dataDir, { ...(same ? cfg : {}), mode: 'gdrive', google: { ...creds, ...tok } });
          note = '';
          await afterSwitch();
        });
        return page(true, `Đã kết nối Google Drive${tok.email ? ` (${tok.email})` : ''}. Quay lại app JP Study.`);
      } catch (e) {
        return page(false, (e as Error).message);
      }
    },
    disconnect: () =>
      serial(async () => {
        const cfg = readCfg(dataDir);
        if (cfg.google?.refreshToken) await revoke(f, cfg.google.refreshToken);
        writeCfg(dataDir, { google: cfg.google && { clientId: cfg.google.clientId, clientSecret: cfg.google.clientSecret } });
        note = '';
        return status();
      }),
    requestPull: () => writeCfg(dataDir, { ...readCfg(dataDir), forcePull: true }),
  };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
function page(ok: boolean, msg: string) {
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>JP Study</title>
<style>body{font:16px/1.6 'Segoe UI',system-ui,sans-serif;background:#f6f7f9;color:#1b2330;display:grid;place-items:center;height:100vh;margin:0}
main{background:#fff;border:1px solid #dde1e7;border-radius:10px;padding:28px 36px;max-width:520px}h1{font-size:20px;margin:0 0 8px;color:${ok ? '#1d7a3e' : '#b3261e'}}</style></head>
<body><main><h1>${ok ? 'Đã kết nối' : 'Chưa kết nối được'}</h1><p>${esc(msg)}</p><p>Có thể đóng tab này.</p></main></body></html>`;
}

/** Likely Google Drive for desktop / OneDrive roots on this machine. */
export function suggestFolders(): string[] {
  const out: string[] = [];
  const names = ['My Drive', 'マイドライブ', 'Drive của tôi'];
  if (process.platform === 'win32') {
    for (const l of 'DEFGHIJKLMNOPQRSTUVWXYZ') for (const n of names) out.push(`${l}:\\${n}`);
  }
  const home = os.homedir();
  for (const n of names) out.push(path.join(home, 'Google Drive', n));
  out.push(path.join(home, 'Google Drive'));
  return out.filter(isDir);
}

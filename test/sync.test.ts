import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { type DB, openDb } from '../server/db';
import { createSync, readCfg, SUB, syncOnStart } from '../server/sync';

const dirs: string[] = [];
const tmp = (name: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `jpsync-${name}-`));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** One "machine": a data dir whose DB is opened like server/index.ts does (sync on start, then open). */
function machine(name: string) {
  const dataDir = tmp(name);
  let db: DB | null = null;
  return {
    dataDir,
    async start() {
      const note = await syncOnStart(dataDir);
      db = openDb(path.join(dataDir, 'app.db'));
      return { db, sync: createSync(db, dataDir, note), note };
    },
    stop() {
      db?.close();
      db = null;
    },
  };
}
const put = (db: DB, k: string, v: string) => db.prepare('INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)').run(k, v);
const get = (db: DB, k: string) => (db.prepare('SELECT value FROM settings WHERE key = ?').get(k) as { value: string } | undefined)?.value;

describe('folder sync between two machines', () => {
  it('push → other machine pulls on start; edits flow back; conflict needs a choice', async () => {
    const drive = tmp('drive');
    const A = machine('a');
    const B = machine('b');

    // A turns sync on → first push.
    let a = await A.start();
    put(a.db, 'k', 'from-A');
    let st = await a.sync.setFolder(drive);
    expect(st.state).toBe('ok');
    expect(fs.existsSync(path.join(drive, SUB, 'app.db'))).toBe(true);
    A.stop();

    // B already has its own data → conflict on enabling; choosing the Drive copy pulls it at restart.
    let b = await B.start();
    put(b.db, 'k', 'from-B-old');
    st = await b.sync.setFolder(drive);
    expect(st.state).toBe('conflict');
    b.sync.requestPull();
    B.stop();
    b = await B.start();
    expect(b.note).toMatch(/Đã tải dữ liệu/);
    expect(get(b.db, 'k')).toBe('from-A');
    expect(fs.existsSync(path.join(B.dataDir, 'app.before-sync.db'))).toBe(true);
    expect((await b.sync.status()).state).toBe('ok');

    // B studies, pushes (as on quit); A is clean → pulls automatically at start.
    put(b.db, 'k', 'from-B');
    expect((await b.sync.status()).state).toBe('pending');
    expect((await b.sync.push()).state).toBe('ok');
    B.stop();
    a = await A.start();
    expect(get(a.db, 'k')).toBe('from-B');

    // Nothing changed → push is a no-op.
    const before = readCfg(A.dataDir).lastPush;
    expect((await a.sync.push()).state).toBe('ok');
    expect(readCfg(A.dataDir).lastPush).toBe(before);

    // Both change without syncing → A keeps its data at start, status says conflict, plain push refuses.
    put(a.db, 'k', 'A-unsynced');
    A.stop();
    b = await B.start();
    put(b.db, 'k', 'B-newer');
    await b.sync.push();
    B.stop();
    a = await A.start();
    expect(get(a.db, 'k')).toBe('A-unsynced');
    expect((await a.sync.push()).state).toBe('conflict');
    // "Keep this machine" → overwrite the Drive copy.
    expect((await a.sync.push(true)).state).toBe('ok');
    A.stop();
    b = await B.start(); // B was clean after its push → takes A's version
    expect(get(b.db, 'k')).toBe('A-unsynced');
    B.stop();
  });

  it('Drive copy not fully downloaded (hash mismatch) → keep local, no retry loop', async () => {
    const drive = tmp('drive');
    const A = machine('a');
    const B = machine('b');
    const a = await A.start();
    put(a.db, 'k', 'A');
    await a.sync.setFolder(drive);
    A.stop();
    let b = await B.start();
    await b.sync.setFolder(drive);
    b.sync.requestPull();
    B.stop();
    fs.appendFileSync(path.join(drive, SUB, 'app.db'), Buffer.alloc(4096, 1)); // partial / stale file
    b = await B.start();
    expect(b.note).toMatch(/chưa tải về đủ/);
    expect(get(b.db, 'k')).toBeUndefined();
    expect(readCfg(B.dataDir).forcePull).toBe(false);
    B.stop();
  });

  it('folder missing or invalid', async () => {
    const A = machine('a');
    const a = await A.start();
    expect((await a.sync.status()).state).toBe('off');
    await expect(a.sync.setFolder(path.join(A.dataDir, 'nope'))).rejects.toThrow(/Không thấy thư mục/);
    const drive = tmp('drive');
    await a.sync.setFolder(drive);
    fs.rmSync(drive, { recursive: true, force: true });
    expect((await a.sync.status()).state).toBe('missing');
    expect((await a.sync.setFolder(null)).state).toBe('off');
    A.stop();
    expect(await syncOnStart(A.dataDir)).toBe('');
  });
});

/** In-memory Google OAuth + Drive v3 (only what server/gdrive.ts calls). */
function fakeGoogle() {
  const files = new Map<string, { name: string; appProperties: Record<string, string>; body: Buffer; parents: string[] }>();
  const sessions = new Map<string, { id?: string; meta: { name?: string; parents?: string[]; appProperties?: Record<string, string> } }>();
  const g = { offline: false, revoked: new Set<string>(), uploads: 0, files };
  let n = 0;
  const json = (o: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...headers } });
  const f = async (input: string | URL | Request, init: RequestInit = {}) => {
    if (g.offline) throw new TypeError('fetch failed');
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const auth = (init.headers as Record<string, string> | undefined)?.authorization;
    if (url.href.startsWith('https://oauth2.googleapis.com/token')) {
      const p = new URLSearchParams(String(init.body));
      if (p.get('grant_type') === 'authorization_code') {
        if (p.get('code') !== 'good-code' || !p.get('code_verifier')) return json({ error: 'invalid_grant' }, 400);
        const rt = `rt${++n}`;
        return json({ access_token: `at:${rt}`, refresh_token: rt, expires_in: 3600 });
      }
      if (g.revoked.has(p.get('refresh_token')!)) return json({ error: 'invalid_grant' }, 400);
      return json({ access_token: `at:${p.get('refresh_token')}`, expires_in: 3600 });
    }
    if (url.href.startsWith('https://oauth2.googleapis.com/revoke')) {
      g.revoked.add(new URLSearchParams(String(init.body)).get('token')!);
      return json({});
    }
    if (url.hostname === 'upload.fake') {
      const s = sessions.get(url.pathname)!;
      const body = Buffer.from(init.body as Uint8Array);
      const id = s.id ?? `f${++n}`;
      const old = files.get(id);
      files.set(id, { name: s.meta.name ?? old!.name, parents: s.meta.parents ?? old!.parents, appProperties: { ...old?.appProperties, ...s.meta.appProperties }, body });
      g.uploads++;
      return json({ id });
    }
    if (!auth?.startsWith('Bearer at:') || g.revoked.has(auth.slice(10))) return json({ error: 'unauthorized' }, 401);
    if (url.pathname === '/drive/v3/about') return json({ user: { emailAddress: 'me@example.com' } });
    if (url.pathname === '/drive/v3/files' && method === 'GET') {
      expect(url.searchParams.get('spaces')).toBe('appDataFolder');
      return json({ files: [...files].filter(([, v]) => v.parents.includes('appDataFolder')).map(([id, v]) => ({ id, appProperties: v.appProperties })) });
    }
    const m = url.pathname.match(/^\/(upload\/)?drive\/v3\/files(?:\/(\w+))?$/);
    if (m && url.searchParams.get('alt') === 'media') return new Response(new Uint8Array(files.get(m[2])!.body));
    if (m && m[1] && url.searchParams.get('uploadType') === 'resumable') {
      const key = `/s${++n}`;
      sessions.set(key, { id: m[2], meta: JSON.parse(String(init.body)) });
      return new Response(null, { status: 200, headers: { location: `https://upload.fake${key}` } });
    }
    return json({ error: 'not found' }, 404);
  };
  return { g, fetch: f as unknown as typeof fetch };
}

describe('Google Drive sync (REST, appDataFolder)', () => {
  const ID = '123-abc.apps.googleusercontent.com';
  async function login(sync: ReturnType<typeof createSync>) {
    const { url } = sync.googleAuth(ID, 'secret');
    const u = new URL(url);
    expect(u.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.appdata');
    expect(u.searchParams.get('code_challenge_method')).toBe('S256');
    expect(u.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:47331/');
    expect(await sync.googleCallback({ state: 'someone-else', code: 'good-code' })).toBeNull();
    return sync.googleCallback({ state: u.searchParams.get('state'), code: 'good-code' });
  }

  it('login → push gz copy; other machine signs in with same client → chooses Drive copy; offline / revoked handled', async () => {
    const { g, fetch: f } = fakeGoogle();
    const opts = { fetch: f, redirect: 'http://127.0.0.1:47331/' };
    const A = machine('a');
    const B = machine('b');

    const startA = async () => {
      const note = await syncOnStart(A.dataDir, opts);
      const db = openDb(path.join(A.dataDir, 'app.db'));
      return { db, sync: createSync(db, A.dataDir, note, opts), note, stop: () => db.close() };
    };
    const startB = async () => {
      const note = await syncOnStart(B.dataDir, opts);
      const db = openDb(path.join(B.dataDir, 'app.db'));
      return { db, sync: createSync(db, B.dataDir, note, opts), note, stop: () => db.close() };
    };

    let a = await startA();
    put(a.db, 'k', 'A1');
    expect(() => a.sync.googleAuth('bad', 'x')).toThrow(/apps\.googleusercontent/);
    expect(await login(a.sync)).toMatch(/Đã kết nối Google Drive \(me@example.com\)/);
    let st = await a.sync.status();
    expect(st).toMatchObject({ state: 'ok', mode: 'gdrive', google: { clientId: ID, email: 'me@example.com', connected: true } });
    expect(g.uploads).toBe(1);
    expect([...g.files.values()][0].name).toBe('jp-study-app.db.gz');
    a.stop();

    let b = await startB();
    put(b.db, 'k', 'B-own');
    await login(b.sync);
    expect((await b.sync.status()).state).toBe('conflict');
    b.sync.requestPull();
    b.stop();
    b = await startB();
    expect(b.note).toMatch(/Đã tải dữ liệu/);
    expect(get(b.db, 'k')).toBe('A1');
    put(b.db, 'k', 'B2');
    expect((await b.sync.push()).state).toBe('ok');
    b.stop();

    // A starts offline → keeps local data, says so; back online → pulls B's work at next start.
    g.offline = true;
    a = await startA();
    expect(a.note).toMatch(/Không kết nối được Google Drive/);
    expect(get(a.db, 'k')).toBe('A1');
    expect((await a.sync.status()).state).toBe('offline');
    a.stop();
    g.offline = false;
    a = await startA();
    expect(get(a.db, 'k')).toBe('B2');

    // Disconnect revokes the token, keeps the client for a quick re-login.
    st = await a.sync.disconnect();
    expect(st).toMatchObject({ state: 'off', mode: null, google: { clientId: ID, connected: false } });
    expect(g.revoked.size).toBe(1);
    a.stop();

    // B's token revoked elsewhere → "auth" state, nothing lost.
    g.revoked.add(readCfg(B.dataDir).google!.refreshToken!);
    b = await startB();
    expect(b.note).toMatch(/Đăng nhập Google hết hạn/);
    expect((await b.sync.status()).state).toBe('auth');
    b.stop();
  });

  it('denied consent / stale state give an error page, no config change', async () => {
    const { fetch: f } = fakeGoogle();
    const A = machine('a');
    const a = await A.start();
    const sync = createSync(a.db, A.dataDir, '', { fetch: f, redirect: 'http://127.0.0.1:47331/' });
    const { url } = sync.googleAuth(ID, 'secret');
    const state = new URL(url).searchParams.get('state');
    expect(await sync.googleCallback({ state, error: 'access_denied' })).toMatch(/từ chối/);
    expect(await sync.googleCallback({ state, code: 'good-code' })).toBeNull(); // state used up
    const again = new URL(sync.googleAuth(ID, 'secret').url).searchParams.get('state');
    expect(await sync.googleCallback({ state: again, code: 'bad-code' })).toMatch(/Chưa kết nối/);
    expect((await sync.status()).mode).toBeNull();
    A.stop();
  });
});

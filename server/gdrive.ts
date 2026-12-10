import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';

/**
 * Google Drive REST (no SDK): OAuth for installed apps (loopback redirect + PKCE) and a gzipped DB copy
 * in the hidden appDataFolder. That folder is per OAuth client → both machines must use the same Client ID.
 */
export const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const REVOKE = 'https://oauth2.googleapis.com/revoke';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
export const FILE_NAME = 'jp-study-app.db.gz';

export type Fetch = typeof fetch;
export interface GoogleCreds {
  clientId: string;
  clientSecret: string;
  refreshToken?: string;
  email?: string;
}
export interface Meta {
  id: string;
  device: string;
  savedAt: string;
}
export interface Remote {
  meta(): Promise<Meta | null>;
  download(to: string): Promise<void>;
  upload(file: string, meta: Meta): Promise<void>;
}

/** Shared copy cannot be reached right now; `state` goes straight into the sync status. */
export class Unavailable extends Error {
  constructor(
    public state: 'missing' | 'offline' | 'auth',
    message: string,
  ) {
    super(message);
  }
}

const b64url = (b: Buffer) => b.toString('base64url');
export function pkce() {
  const verifier = b64url(crypto.randomBytes(32));
  return { verifier, challenge: b64url(crypto.createHash('sha256').update(verifier).digest()), state: b64url(crypto.randomBytes(16)) };
}

export function authUrl(clientId: string, redirect: string, state: string, challenge: string) {
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent', // always return a refresh token
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return `${AUTH}?${q}`;
}

async function call(f: Fetch, url: string, init: RequestInit, timeoutMs: number) {
  try {
    return await f(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new Unavailable('offline', 'Không kết nối được Google Drive (mất mạng hoặc mạng chặn).');
  }
}
const form = (o: Record<string, string>) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(o).toString(),
});

async function tokenError(r: Response) {
  const j = (await r.json().catch(() => ({}))) as { error?: string; error_description?: string };
  if (j.error === 'invalid_client' || j.error === 'unauthorized_client')
    return new Unavailable('auth', 'Client ID hoặc Client secret không đúng (hoặc client đã bị xoá). Kiểm tra lại trong Google Cloud Console.');
  if (j.error === 'invalid_grant')
    return new Unavailable('auth', `Đăng nhập Google hết hạn hoặc bị thu hồi (${j.error}). Đăng nhập lại.`);
  return new Error(`Google từ chối (${r.status} ${j.error ?? ''} ${j.error_description ?? ''}).`.replace(/\s+\)/, ')'));
}

/** Authorization code → refresh token (+ e-mail of the account, if Drive tells us). */
export async function exchangeCode(f: Fetch, creds: GoogleCreds, code: string, verifier: string, redirect: string) {
  const r = await call(
    f,
    TOKEN,
    form({ client_id: creds.clientId, client_secret: creds.clientSecret, code, code_verifier: verifier, redirect_uri: redirect, grant_type: 'authorization_code' }),
    20_000,
  );
  if (!r.ok) throw await tokenError(r);
  const j = (await r.json()) as { refresh_token?: string; access_token?: string };
  if (!j.refresh_token) throw new Error('Google không trả refresh token. Thử đăng nhập lại.');
  let email: string | undefined;
  try {
    const a = await call(f, `${API}/about?fields=user(emailAddress)`, { headers: { authorization: `Bearer ${j.access_token}` } }, 10_000);
    if (a.ok) email = ((await a.json()) as { user?: { emailAddress?: string } }).user?.emailAddress;
  } catch {
    /* optional */
  }
  return { refreshToken: j.refresh_token, email };
}

export async function revoke(f: Fetch, token: string) {
  try {
    await call(f, REVOKE, form({ token }), 10_000);
  } catch {
    /* best effort */
  }
}

const tokens = new Map<string, { token: string; until: number }>();

export function driveRemote(f: Fetch, creds: GoogleCreds, timeouts = { meta: 15_000, transfer: 90_000 }): Remote {
  const refresh = creds.refreshToken!;
  async function accessToken(renew = false) {
    const c = tokens.get(refresh);
    if (c && !renew && c.until > Date.now() + 60_000) return c.token;
    const r = await call(f, TOKEN, form({ client_id: creds.clientId, client_secret: creds.clientSecret, refresh_token: refresh, grant_type: 'refresh_token' }), timeouts.meta);
    if (!r.ok) throw await tokenError(r);
    const j = (await r.json()) as { access_token: string; expires_in?: number };
    tokens.set(refresh, { token: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 });
    return j.access_token;
  }
  async function api(url: string, init: RequestInit = {}, timeout = timeouts.meta): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const token = await accessToken(attempt > 0);
      const r = await call(f, url, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${token}` } }, timeout);
      if (r.status === 401 && attempt === 0) continue;
      if (r.status === 401) throw new Unavailable('auth', 'Google Drive từ chối quyền truy cập. Đăng nhập lại.');
      if (!r.ok) throw new Error(`Google Drive lỗi ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`);
      return r;
    }
  }
  async function find(): Promise<{ id: string; appProperties?: Record<string, string> } | null> {
    const q = new URLSearchParams({
      spaces: 'appDataFolder',
      q: `name = '${FILE_NAME}' and trashed = false`,
      fields: 'files(id, appProperties, modifiedTime)',
      orderBy: 'modifiedTime desc',
      pageSize: '10',
    });
    const j = (await (await api(`${API}/files?${q}`)).json()) as { files?: { id: string; appProperties?: Record<string, string> }[] };
    return j.files?.[0] ?? null;
  }
  return {
    async meta() {
      const p = (await find())?.appProperties;
      return p?.id ? { id: p.id, device: p.device ?? '?', savedAt: p.savedAt ?? '' } : null;
    },
    async download(to) {
      const file = await find();
      if (!file) throw new Error('Trên Google Drive chưa có dữ liệu.');
      const r = await api(`${API}/files/${file.id}?alt=media`, {}, timeouts.transfer);
      fs.writeFileSync(to, zlib.gunzipSync(Buffer.from(await r.arrayBuffer())));
    },
    async upload(file, meta) {
      const gz = zlib.gzipSync(fs.readFileSync(file));
      const existing = await find();
      const appProperties = { id: meta.id, device: meta.device.slice(0, 60), savedAt: meta.savedAt };
      const session = await api(
        existing ? `${UPLOAD}/files/${existing.id}?uploadType=resumable` : `${UPLOAD}/files?uploadType=resumable`,
        {
          method: existing ? 'PATCH' : 'POST',
          headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': 'application/gzip', 'x-upload-content-length': String(gz.length) },
          body: JSON.stringify(existing ? { appProperties } : { name: FILE_NAME, parents: ['appDataFolder'], appProperties }),
        },
      );
      const location = session.headers.get('location');
      if (!location) throw new Error('Google Drive không mở được phiên upload.');
      const r = await call(f, location, { method: 'PUT', headers: { 'content-type': 'application/gzip' }, body: gz }, timeouts.transfer);
      if (!r.ok) throw new Error(`Upload lên Google Drive lỗi ${r.status}.`);
    },
  };
}

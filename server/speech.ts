/** P3 speaking practice: whisper.cpp (local, CPU) → kana alignment against the model sentence. */
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SpeakItem, SpeechModelId, SpeechResult, SpeechStatus, SpeechToken } from '../shared/types';
import type { DB } from './db';
import { recordMistakes } from './mistakes';
import { kataToHira, tokenize } from './nlp';
import { getSettings } from './study';

export const MODELS: Record<SpeechModelId, { file: string; label: string; mb: number }> = {
  'base-q5_1': { file: 'ggml-base-q5_1.bin', label: 'Base — nhanh, kém chính xác', mb: 60 },
  'small-q5_1': { file: 'ggml-small-q5_1.bin', label: 'Small — cân bằng (khuyên dùng)', mb: 190 },
  'large-v3-turbo-q5_0': { file: 'ggml-large-v3-turbo-q5_0.bin', label: 'Large v3 turbo — chính xác nhất, chậm hơn', mb: 574 },
};
const MODEL_URL = (file: string) => `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${file}`;
const UA = { 'user-agent': 'jp-study-app' };

export class SpeechError extends Error {}

export function createSpeech(db: DB, dataDir: string) {
  const root = path.join(dataDir, 'whisper');
  const binDir = path.join(root, 'bin');
  const modelDir = path.join(root, 'models');
  let job: SpeechStatus['job'] = null;

  const findBin = (dir: string): string | null => {
    if (!fs.existsSync(dir)) return null;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        const r = findBin(p);
        if (r) return r;
      } else if (/^whisper-cli(\.exe)?$/i.test(e.name)) return p;
    }
    return null;
  };
  const modelPath = (id: SpeechModelId) => path.join(modelDir, MODELS[id].file);

  function status(): SpeechStatus {
    const model = getSettings(db).speechModel;
    const binary = !!findBin(binDir);
    const models = (Object.keys(MODELS) as SpeechModelId[]).map((id) => ({ id, label: MODELS[id].label, mb: MODELS[id].mb, installed: fs.existsSync(modelPath(id)) }));
    return { ready: binary && fs.existsSync(modelPath(model)), binary, model, models, job };
  }

  async function download(url: string, to: string, step: 'binary' | 'model', model: SpeechModelId) {
    const res = await fetch(url, { headers: UA, redirect: 'follow' });
    if (!res.ok || !res.body) throw new Error(`Tải thất bại (${res.status}) ${url}`);
    const total = Number(res.headers.get('content-length')) || 0;
    job = { step, model, received: 0, total, error: null, done: false };
    const part = `${to}.part`;
    const out = fs.createWriteStream(part);
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!out.write(value)) await new Promise((r) => out.once('drain', r));
      job.received += value.length;
    }
    await new Promise<void>((r, j) => out.end((e?: Error | null) => (e ? j(e) : r())));
    fs.renameSync(part, to);
  }

  async function installBinary(model: SpeechModelId) {
    const rels = (await (await fetch('https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=15', { headers: UA })).json()) as {
      tag_name: string;
      assets: { name: string; browser_download_url: string }[];
    }[];
    const asset = rels.flatMap((r) => r.assets).find((a) => a.name === 'whisper-bin-x64.zip');
    if (!asset) throw new Error('Không tìm thấy bản whisper.cpp cho Windows x64.');
    fs.rmSync(binDir, { recursive: true, force: true });
    fs.mkdirSync(binDir, { recursive: true });
    const zip = path.join(binDir, asset.name);
    await download(asset.browser_download_url, zip, 'binary', model);
    await unzip(zip, binDir);
    fs.rmSync(zip, { force: true });
    if (!findBin(binDir)) throw new Error('Giải nén xong nhưng không thấy whisper-cli.exe.');
  }

  /** Background install of the binary (if missing) and the model; progress via status().job. */
  function install(model: SpeechModelId) {
    if (!MODELS[model]) throw new SpeechError('Model không hợp lệ.');
    if (job && !job.done && !job.error) throw new SpeechError('Đang tải, chờ xong đã.');
    fs.mkdirSync(modelDir, { recursive: true });
    job = { step: 'binary', model, received: 0, total: 0, error: null, done: false };
    (async () => {
      try {
        if (!findBin(binDir)) await installBinary(model);
        if (!fs.existsSync(modelPath(model))) await download(MODEL_URL(MODELS[model].file), modelPath(model), 'model', model);
        job = { ...job!, done: true };
      } catch (e) {
        job = { ...job!, error: (e as Error).message };
      }
    })();
    return status();
  }

  /** 16 kHz mono WAV → text (Japanese). */
  async function transcribe(wav: Buffer): Promise<string> {
    const bin = findBin(binDir);
    const model = modelPath(getSettings(db).speechModel);
    if (!bin || !fs.existsSync(model)) throw new SpeechError('Chưa cài nhận giọng nói: vào “Luyện nói” để cài.');
    if (wav.length < 1000 || wav.toString('ascii', 0, 4) !== 'RIFF') throw new SpeechError('File ghi âm không hợp lệ.');
    const tmp = path.join(os.tmpdir(), `jp-study-${crypto.randomUUID()}.wav`);
    fs.writeFileSync(tmp, wav);
    const threads = String(Math.max(2, Math.min(8, os.cpus().length - 2)));
    try {
      return await new Promise<string>((resolve, reject) => {
        const child = spawn(bin, ['-m', model, '-f', tmp, '-l', 'ja', '-nt', '-np', '-t', threads], { cwd: path.dirname(bin), windowsHide: true });
        let out = '';
        let err = '';
        const timer = setTimeout(() => {
          child.kill();
          reject(new SpeechError('Nhận giọng nói quá lâu.'));
        }, 120_000);
        child.stdout.on('data', (d) => (out += d));
        child.stderr.on('data', (d) => (err += d));
        child.on('error', (e) => {
          clearTimeout(timer);
          reject(new SpeechError(`Không chạy được whisper: ${e.message}`));
        });
        child.on('close', (code) => {
          clearTimeout(timer);
          if (code !== 0) return reject(new SpeechError(`whisper lỗi (mã ${code}): ${err.slice(-300)}`));
          resolve(cleanTranscript(out));
        });
      });
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }

  async function check(wav: Buffer, text: string, sentenceId: number | null): Promise<SpeechResult> {
    const t0 = Date.now();
    const transcript = await transcribe(wav);
    const r = await compareSpeech(text, transcript);
    db.prepare('INSERT INTO speech_attempts (sentence_id, text, transcript, score) VALUES (?, ?, ?, ?)').run(sentenceId, text, transcript, r.score);
    if (transcript && r.score >= 30 && r.score < 85) {
      const bad = r.tokens.filter((t) => t.kana.length >= 2 && t.ok < 0.5).slice(0, 3);
      recordMistakes(db, 'speak', text, bad.map((t) => ({ part: t.surface, fix: t.kana, why: `Máy nghe được: ${transcript}` })));
    }
    return { ...r, ms: Date.now() - t0 };
  }

  /** Sentences of learned words, least practised / weakest first. */
  function queue(limit = 20): SpeakItem[] {
    return db
      .prepare(
        `SELECT s.id, s.jp, s.vi, n.word,
           (SELECT COUNT(*) FROM speech_attempts a WHERE a.sentence_id = s.id) attempts,
           (SELECT MAX(score) FROM speech_attempts a WHERE a.sentence_id = s.id) best
         FROM sentences s JOIN notes n ON n.id = s.note_id
         WHERE n.introduced_at IS NOT NULL AND length(s.jp) <= 70
         ORDER BY (best >= 90), attempts, best, n.introduced_at DESC
         LIMIT ?`,
      )
      .all(limit) as SpeakItem[];
  }

  /** Free speech (role-play answer) → text only. */
  async function transcribeOnly(wav: Buffer): Promise<{ text: string; ms: number }> {
    const t0 = Date.now();
    return { text: await transcribe(wav), ms: Date.now() - t0 };
  }

  return { status, install, check, queue, transcribe: transcribeOnly };
}

/** Windows' own bsdtar reads .zip (a GNU tar earlier on PATH, e.g. from Git, does not); PowerShell as fallback. */
function unzip(zip: string, dir: string): Promise<void> {
  const sysTar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  return new Promise((resolve, reject) => {
    const done = (e: Error | null) => (e ? reject(e) : resolve());
    if (process.platform === 'win32' && fs.existsSync(sysTar)) execFile(sysTar, ['-xf', zip, '-C', dir], done);
    else if (process.platform === 'win32')
      execFile('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${dir}' -Force`], done);
    else execFile('unzip', ['-o', zip, '-d', dir], done);
  });
}

/** whisper prints one segment per line; drop blanks and bracketed noise tags like [音楽]. */
export function cleanTranscript(out: string): string {
  return out
    .split(/\r?\n/)
    .map((l) => l.replace(/\[[^\]]*\]|（[^）]*）|\([^)]*\)/g, '').trim())
    .filter(Boolean)
    .join('');
}

const SKIP = /[\s。、，,．.！!？?「」『』（）()・…〜~：:；;"'“”‘’\-]/gu;

async function kanaTokens(text: string) {
  return (await tokenize(text)).map((t) => ({
    surface: t.surface,
    kana: kataToHira(t.reading ?? t.surface).normalize('NFKC').replace(SKIP, '').toLowerCase(),
  }));
}

/** Character-level edit-distance alignment of what was heard against the target, mapped back onto target words. */
export async function compareSpeech(target: string, transcript: string): Promise<Omit<SpeechResult, 'ms'>> {
  const tt = await kanaTokens(target);
  const heard = (await kanaTokens(transcript)).map((t) => t.kana).join('');
  const T = tt.map((t) => t.kana).join('');
  const n = T.length;
  const m = heard.length;
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (T[i - 1] === heard[j - 1] ? 0 : 1));
  const matched = new Array<boolean>(n).fill(false);
  for (let i = n, j = m; i > 0 && j > 0; ) {
    if (T[i - 1] === heard[j - 1] && d[i][j] === d[i - 1][j - 1]) {
      matched[i - 1] = true;
      i--;
      j--;
    } else if (d[i][j] === d[i - 1][j - 1] + 1) {
      i--;
      j--;
    } else if (d[i][j] === d[i - 1][j] + 1) i--;
    else j--;
  }
  let at = 0;
  const tokens: SpeechToken[] = tt.map((t) => {
    const len = t.kana.length;
    const ok = len ? matched.slice(at, at + len).filter(Boolean).length / len : 1;
    at += len;
    return { surface: t.surface, kana: t.kana, ok: Math.round(ok * 100) / 100 };
  });
  const score = n ? Math.max(0, Math.round(100 * (1 - d[n][m] / Math.max(n, 1)))) : 0;
  return { transcript, heardKana: heard, targetKana: T, score, tokens };
}

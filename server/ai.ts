import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Autofill, Explain, SentenceExplain, WriteGrade } from '../shared/types';
import { hasVi } from '../shared/vi';
import type { DB } from './db';

/** The user's own Claude Code CLI (`claude -p`); the app stores no API key. */
function claudeBin(): string {
  const exe = process.platform === 'win32' ? 'claude.exe' : 'claude';
  const local = path.join(os.homedir(), '.local', 'bin', exe);
  return fs.existsSync(local) ? local : exe;
}

const SYSTEM = [
  'Bạn là giáo viên tiếng Nhật cho người Việt làm IT (Comtor / BrSE).',
  'Giải thích ngắn gọn, dễ hiểu, bằng tiếng Việt. Ví dụ ưu tiên bối cảnh dự án phần mềm với khách Nhật.',
  'Mọi lời giải thích, nhận xét, lý do LUÔN viết bằng tiếng Việt (chỉ trích dẫn tiếng Nhật khi cần).',
  'Chỉ trả về đúng một object JSON, không markdown, không giải thích ngoài JSON.',
].join('\n');

export class AiError extends Error {}

export function runClaude(prompt: string, cwd: string, timeoutMs = 90_000): Promise<string> {
  fs.mkdirSync(cwd, { recursive: true });
  const args = [
    '-p',
    '--output-format', 'json',
    '--model', 'haiku',
    '--tools', '',
    '--strict-mcp-config',
    '--no-session-persistence',
    '--system-prompt', SYSTEM,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(claudeBin(), args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new AiError('Claude trả lời quá lâu (hết thời gian chờ).'));
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new AiError(`Không chạy được Claude Code CLI: ${e.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out);
        if (j.is_error) return reject(new AiError(String(j.result || 'Claude báo lỗi.')));
        resolve(String(j.result ?? ''));
      } catch {
        const msg = `${err}\n${out}`;
        if (/log ?in|auth/i.test(msg)) return reject(new AiError('Claude Code chưa đăng nhập: chạy `claude` rồi đăng nhập.'));
        reject(new AiError(`Claude lỗi (mã ${code}): ${msg.trim().slice(0, 300)}`));
      }
    });
    child.stdin.end(prompt);
  });
}

export function extractJson<T>(s: string): T {
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new AiError('Claude không trả về JSON.');
  return JSON.parse(s.slice(a, b + 1)) as T;
}

const VI_MARK = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;
/** Has Vietnamese diacritics (an explanation that quotes Japanese still passes). */
export const isVietnamese = (s: string) => VI_MARK.test(s);

export const VI_RULE =
  'NGÔN NGỮ: mọi trường có đuôi _vi (giải thích, nhận xét, gợi ý) viết bằng TIẾNG VIỆT có dấu — người đọc không hiểu giải thích bằng tiếng Nhật; chỉ trích tiếng Nhật trong 「」.';

/**
 * Run a prompt that must return JSON whose explanations are Vietnamese.
 * haiku sometimes answers a Japanese-heavy prompt in Japanese: check and ask once more.
 */
export async function askJson(prompt: string, aiDir: string, viTexts: (r: Record<string, unknown>) => unknown[], timeoutMs = 90_000): Promise<Record<string, unknown>> {
  const full = `${VI_RULE}\n\n${prompt}\n\n${VI_RULE}`;
  const ok = (r: Record<string, unknown>) => {
    const t = viTexts(r).map(str).filter((x) => x.trim().length > 8);
    return !t.length || t.filter(isVietnamese).length / t.length >= 0.7;
  };
  const r = extractJson<Record<string, unknown>>(await runClaude(full, aiDir, timeoutMs));
  if (ok(r)) return r;
  const again = extractJson<Record<string, unknown>>(
    await runClaude(`${full}\n\nLƯU Ý: lần trước bạn viết phần giải thích / nhận xét bằng tiếng Nhật — SAI. Trả lời lại, mọi trường _vi bằng tiếng Việt.`, aiDir, timeoutMs),
  );
  return ok(again) ? again : r;
}

/** Values of `key` inside an array of objects (for askJson's check). */
export const pluck = (v: unknown, key: string): unknown[] => (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>)[key] : '')) : []);

export async function cached<T>(db: DB, key: string, make: () => Promise<T>): Promise<T> {
  const k = crypto.createHash('sha256').update(key).digest('hex');
  const hit = db.prepare('SELECT value FROM ai_cache WHERE key = ?').get(k) as { value: string } | undefined;
  if (hit) return JSON.parse(hit.value) as T;
  const v = await make();
  db.prepare('INSERT OR REPLACE INTO ai_cache (key, value) VALUES (?, ?)').run(k, JSON.stringify(v));
  return v;
}

export function cachedExplain(db: DB, text: string, sentence: string): Explain | null {
  const k = crypto.createHash('sha256').update(explainKey(text, sentence)).digest('hex');
  const hit = db.prepare('SELECT value FROM ai_cache WHERE key = ?').get(k) as { value: string } | undefined;
  return hit ? (JSON.parse(hit.value) as Explain) : null;
}

const explainKey = (text: string, sentence: string) => `explain:v1\n${text}\n${sentence}`;

/** Explain a word or phrase in the context of its sentence. */
export function explain(db: DB, aiDir: string, text: string, sentence: string): Promise<Explain> {
  return cached(db, explainKey(text, sentence), async () => {
    const prompt = [
      `Từ/cụm cần giải thích: 「${text}」`,
      sentence && sentence !== text ? `Câu chứa nó: 「${sentence}」` : '',
      '',
      'Trả về JSON với các khoá:',
      '- base: dạng từ điển của từ/cụm (động từ chia → nguyên mẫu; cụm ngữ pháp → mẫu dạng 〜…)',
      '- reading: cách đọc hiragana của base',
      '- han_viet: âm Hán Việt của phần kanji trong base, viết thường; "" nếu không có kanji',
      '- meaning_vi: nghĩa ngắn gọn đúng theo ngữ cảnh câu (≤ 12 từ)',
      '- explanation: 2–4 câu tiếng Việt dễ hiểu: nghĩa trong câu này, sắc thái / mức lịch sự, cấu trúc ngữ pháp nếu là cụm, khi nào dùng trong công việc',
      '- example_jp: 1 câu ví dụ khác trong bối cảnh dự án IT với khách Nhật',
      '- example_vi: bản dịch tiếng Việt của example_jp',
    ]
      .filter((l) => l !== null)
      .join('\n');
    const r = await askJson(prompt, aiDir, (x) => [x.meaning_vi, x.explanation]);
    return {
      base: String(r.base ?? text),
      reading: String(r.reading ?? ''),
      han_viet: String(r.han_viet ?? ''),
      meaning_vi: String(r.meaning_vi ?? ''),
      explanation: String(r.explanation ?? ''),
      example_jp: String(r.example_jp ?? ''),
      example_vi: String(r.example_vi ?? ''),
    };
  });
}

export const str = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
export const arr = <T>(v: unknown, f: (x: Record<string, unknown>) => T, max: number): T[] =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').slice(0, max).map((x) => f(x as Record<string, unknown>)) : [];

/** Grade a VN→JP translation written by the learner. */
export const writeKey = (a: { vi: string; model: string; word: string; answer: string }) => `write:v4\n${a.vi}\n${a.model}\n${a.word}\n${a.answer}`;

/** A grade already in the cache (attempts logged before grades were stored). */
export function cachedWriteGrade(db: DB, a: { vi: string; model: string; word: string; answer: string }): WriteGrade | null {
  const k = crypto.createHash('sha256').update(writeKey(a)).digest('hex');
  const hit = db.prepare('SELECT value FROM ai_cache WHERE key = ?').get(k) as { value: string } | undefined;
  return hit ? (JSON.parse(hit.value) as WriteGrade) : null;
}

export function gradeWriting(
  db: DB,
  aiDir: string,
  a: { vi: string; model: string; word: string; answer: string },
): Promise<WriteGrade> {
  return cached(db, writeKey(a), async () => {
    const prompt = [
      'Người học dịch câu tiếng Việt sang tiếng Nhật. Hãy chấm.',
      `Câu tiếng Việt: ${a.vi}`,
      `Đáp án mẫu: 「${a.model}」`,
      a.word ? `Từ cần dùng: 「${a.word}」 (dùng từ đồng nghĩa hợp lý vẫn chấp nhận nhưng nêu ra)` : 'Không bắt buộc từ nào: uses_target = true.',
      `Bài làm: 「${a.answer}」`,
      '',
      'Nguyên tắc: khác đáp án mẫu nhưng đúng nghĩa, đúng ngữ pháp, tự nhiên trong công việc → vẫn đúng. Bỏ qua khác biệt dấu câu / khoảng trắng.',
      'Trả về JSON với các khoá:',
      '- verdict: "correct" (đúng, tự nhiên) | "acceptable" (hiểu được nhưng có lỗi nhỏ / chưa tự nhiên) | "wrong" (sai nghĩa hoặc sai ngữ pháp nặng)',
      '- score: 0–100',
      '- meaning_ok: true/false',
      '- uses_target: bài làm có dùng từ cần dùng (kể cả dạng chia) không',
      '- corrected: bài làm sau khi sửa tối thiểu (giữ cách diễn đạt của người học)',
      '- natural: cách nói tự nhiên trong công việc với khách Nhật',
      '- issues: tối đa 4 lỗi, mỗi lỗi {part: phần sai trong bài làm, fix: sửa thành, why_vi: giải thích ngắn bằng tiếng Việt}',
      '- comment_vi: 1–2 câu nhận xét bằng tiếng Việt, thân thiện, cụ thể',
      '- suggested: mức nhớ gợi ý 1 (quên/sai) | 2 (khó, lỗi đáng kể) | 3 (nhớ, lỗi nhỏ) | 4 (dễ, hoàn hảo)',
      '',
      'BẮT BUỘC: "why_vi" và "comment_vi" viết bằng TIẾNG VIỆT, người đọc không hiểu giải thích bằng tiếng Nhật (chỉ trích dẫn tiếng Nhật trong 「」). corrected / natural / part / fix là tiếng Nhật.',
      'Ví dụ: {"part":"洗い出す項目","fix":"洗い出すべき項目","why_vi":"Thêm 「〜べき」 để nói rõ đây là hạng mục cần phải liệt kê."}, "comment_vi":"Dùng đúng 「洗い出す」, câu hiểu được; thêm 「〜に伴い」 sẽ trang trọng hơn."',
    ].join('\n');
    const r = await askJson(prompt, aiDir, (x) => [x.comment_vi, ...pluck(x.issues, 'why_vi')]);
    const verdict = ['correct', 'acceptable', 'wrong'].includes(str(r.verdict)) ? (str(r.verdict) as WriteGrade['verdict']) : 'acceptable';
    const sug = Math.min(4, Math.max(1, Math.round(Number(r.suggested) || (verdict === 'correct' ? 3 : verdict === 'wrong' ? 1 : 2))));
    return {
      verdict,
      score: Math.min(100, Math.max(0, Math.round(Number(r.score) || 0))),
      meaning_ok: !!r.meaning_ok,
      uses_target: !!r.uses_target,
      corrected: str(r.corrected),
      natural: str(r.natural),
      issues: arr(r.issues, (x) => ({ part: str(x.part), fix: str(x.fix), why: str(x.why_vi ?? x.why) }), 4),
      comment: str(r.comment_vi ?? r.comment),
      suggested: sug as WriteGrade['suggested'],
    };
  });
}

export interface GlossItem {
  word: string;
  reading?: string;
  en?: string;
}
const glossKey = (word: string) => crypto.createHash('sha256').update(`gloss:v1\n${word}`).digest('hex');
const glossing = new Map<string, Promise<Record<string, string>>>();

/** Short Vietnamese meaning of each word (≤ 40 per AI call); cached per word. '' = AI had no answer. */
export async function glossVi(db: DB, aiDir: string, items: GlossItem[], ask = askJson): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const get = db.prepare('SELECT value FROM ai_cache WHERE key = ?');
  const missing = items.filter((x) => {
    const hit = get.get(glossKey(x.word)) as { value: string } | undefined;
    if (hit) out[x.word] = JSON.parse(hit.value) as string;
    return !hit;
  });
  if (!missing.length) return out;
  const key = missing.map((x) => x.word).join('\n');
  let job = glossing.get(key); // the same words asked twice at once → one AI call
  if (!job) {
    job = (async () => {
      const prompt = [
        'Dịch nghĩa các từ / cụm tiếng Nhật sau sang tiếng Việt cho người Việt làm IT với khách Nhật.',
        'Danh sách (số. từ (cách đọc) — nghĩa tiếng Anh tham khảo, có thể thiếu hoặc sai):',
        ...missing.map((x, i) => `${i + 1}. ${x.word}${x.reading && x.reading !== x.word ? ` (${x.reading})` : ''}${x.en ? ` — ${x.en.slice(0, 160)}` : ''}`),
        '',
        'Trả về JSON {"items": [{"i": số, "meaning_vi": "..."}]} đủ mọi số trong danh sách.',
        'meaning_vi: TIẾNG VIỆT có dấu, ngắn gọn (≤ 12 từ), nghĩa hay gặp nhất trong công việc trước, các nghĩa cách nhau bằng dấu phẩy. Thuật ngữ / từ mượn tiếng Anh: giữ thuật ngữ và kèm giải nghĩa tiếng Việt, vd "deploy (triển khai lên môi trường)".',
      ].join('\n');
      const r = await ask(prompt, aiDir, (x) => pluck(x.items, 'meaning_vi'));
      const res: Record<string, string> = Object.fromEntries(missing.map((x) => [x.word, '']));
      const put = db.prepare('INSERT OR REPLACE INTO ai_cache (key, value) VALUES (?, ?)');
      for (const x of Array.isArray(r.items) ? (r.items as Record<string, unknown>[]) : []) {
        const w = missing[Number(x?.i) - 1]?.word;
        const vi = str(x?.meaning_vi).trim();
        if (!w || !hasVi(vi)) continue;
        res[w] = vi;
        put.run(glossKey(w), JSON.stringify(vi));
      }
      return res;
    })().finally(() => glossing.delete(key));
    glossing.set(key, job);
  }
  return { ...out, ...(await job) };
}

/** Fill the fields of a new / incomplete word, with IT-context example sentences. */
export function autofill(db: DB, aiDir: string, word: string, context = ''): Promise<Autofill> {
  return cached(db, `autofill:v1\n${word}\n${context}`, async () => {
    const prompt = [
      `Từ / cụm tiếng Nhật: 「${word}」`,
      context ? `Ngữ cảnh gặp từ này: 「${context}」` : '',
      '',
      'Tạo mục từ vựng cho người Việt làm Comtor / BrSE. Trả về JSON với các khoá:',
      '- word: dạng từ điển (giữ nguyên nếu đã đúng)',
      '- reading: cách đọc hiragana (katakana giữ nguyên nếu là từ ngoại lai)',
      '- han_viet: âm Hán Việt của phần kanji, viết thường; "" nếu không có kanji',
      '- meaning_vi: nghĩa tiếng Việt ngắn gọn (≤ 10 từ), nghĩa dùng trong IT / công việc trước; thuật ngữ tiếng Anh thì kèm giải nghĩa tiếng Việt, vd "unit test (kiểm thử đơn vị)"',
      '- meaning_en: nghĩa tiếng Anh ngắn gọn',
      '- usage: 1–2 câu tiếng Việt: khi nào dùng trong dự án, sắc thái, lưu ý',
      '- examples: 3 câu ví dụ thực tế trong dự án phần mềm với khách Nhật (báo cáo, họp, chat, ticket), mỗi câu {jp, vi}; câu ngắn gọn, lịch sự vừa phải',
    ]
      .filter(Boolean)
      .join('\n');
    const r = await askJson(prompt, aiDir, (x) => [x.meaning_vi, x.usage]);
    return {
      word: str(r.word) || word,
      reading: str(r.reading),
      han_viet: str(r.han_viet).toLowerCase(),
      meaning_vi: str(r.meaning_vi),
      meaning_en: str(r.meaning_en),
      usage: str(r.usage),
      examples: arr(r.examples, (x) => ({ jp: str(x.jp), vi: str(x.vi) }), 5).filter((x) => x.jp),
    };
  });
}

export function cachedSentence(db: DB, sentence: string): SentenceExplain | null {
  const k = crypto.createHash('sha256').update(`sentence:v1\n${sentence}`).digest('hex');
  const hit = db.prepare('SELECT value FROM ai_cache WHERE key = ?').get(k) as { value: string } | undefined;
  return hit ? (JSON.parse(hit.value) as SentenceExplain) : null;
}

/** Break a whole sentence down: translation, parts, grammar, politeness, alternatives. */
export function explainSentence(db: DB, aiDir: string, sentence: string): Promise<SentenceExplain> {
  return cached(db, `sentence:v1\n${sentence}`, async () => {
    const prompt = [
      `Câu: 「${sentence}」`,
      '',
      'Phân tích câu cho người Việt làm IT với khách Nhật. Trả về JSON với các khoá:',
      '- natural_vi: dịch tự nhiên',
      '- literal_vi: dịch sát từng ý (để hiểu cấu trúc)',
      '- parts: các cụm theo thứ tự trong câu, mỗi cụm {jp, reading (hiragana), meaning (tiếng Việt ngắn)}; gộp trợ từ vào cụm đứng trước',
      '- grammar: tối đa 4 mẫu ngữ pháp đáng chú ý, mỗi mẫu {pattern (dạng 〜…), explain (tiếng Việt, 1–2 câu)}',
      '- politeness: mức lịch sự (thường / です・ます / kính ngữ / khiêm nhường) và dùng được với ai',
      '- alternatives: 2 cách nói khác (một cách lịch sự hơn với khách, một cách thân mật trong team), mỗi cách {jp, vi, note}',
    ].join('\n');
    const r = await askJson(prompt, aiDir, (x) => [x.natural_vi, x.literal_vi, x.politeness, ...pluck(x.parts, 'meaning'), ...pluck(x.grammar, 'explain')]);
    return {
      natural_vi: str(r.natural_vi),
      literal_vi: str(r.literal_vi),
      parts: arr(r.parts, (x) => ({ jp: str(x.jp), reading: str(x.reading), meaning: str(x.meaning) }), 20),
      grammar: arr(r.grammar, (x) => ({ pattern: str(x.pattern), explain: str(x.explain) }), 4),
      politeness: str(r.politeness),
      alternatives: arr(r.alternatives, (x) => ({ jp: str(x.jp), vi: str(x.vi), note: str(x.note) }), 3),
    };
  });
}

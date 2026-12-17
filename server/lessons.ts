/** P4 lessons: keigo table + mail articles / templates from the source Excel, keigo drill, AI-graded rewrites and mails. */
import type ExcelJS from 'exceljs';
import type { KeigoRow, Lesson, MailGrade, RewriteGrade, RewriteTask } from '../shared/types';
import { arr, askJson, cached, pluck, str } from './ai';
import type { DB } from './db';
import { normalizeJp } from './features';
import { cellText } from './importExcel';
import { recordMistakes, recordScore } from './mistakes';
import { tokenize } from './nlp';
import { clean, hasJapanese } from './parse';

/** Obvious typos in the source sheet "Bố cục email" (wrong kanji / broken keigo), fixed so they are not learnt. */
const TYPO: [RegExp, string][] = [
  [/早遠/g, '早速'],
  [/進歩/g, '進捗'],
  [/お連絡/g, 'ご連絡'],
  [/仰いた/g, 'おっしゃった'],
  [/送付お願えます/g, '送付いただけます'],
  [/申し出し/g, '申し出'],
  [/ご迷惑を掛けていたしますが/g, 'ご迷惑をお掛けいたしますが'],
  [/なんとぞ/g, 'なにとぞ'],
  [/ご不便をお掛けますが/g, 'ご不便をお掛けしますが'],
  [/入力してまいました/g, '入力してしまいました'],
  [/ご迷惑をお掛け申し訳/g, 'ご迷惑をお掛けして申し訳'],
  [/。。/g, '。'],
];
const fixTypos = (s: string) => TYPO.reduce((a, [re, to]) => a.replace(re, to), s);

type Row = { kind: Lesson['kind']; category: string; title: string; body: string };

function sheetRows(ws: ExcelJS.Worksheet, cols: number[]): { no: number; c: string[] }[] {
  const out: { no: number; c: string[] }[] = [];
  ws.eachRow({ includeEmpty: false }, (row, no) => out.push({ no, c: cols.map((k) => clean(cellText(row.getCell(k).value))) }));
  return out;
}

export function readLessons(wb: ExcelJS.Workbook): Row[] {
  const rows: Row[] = [];
  const keigo = wb.getWorksheet('尊敬語');
  if (keigo) {
    let pairs = false;
    for (const { c } of sheetRows(keigo, [1, 2, 3, 4])) {
      const [a, b, k, t] = c;
      if (a === '×') {
        pairs = true;
        continue;
      }
      if (pairs) {
        if (a && b) rows.push({ kind: 'keigo-fix', category: 'Sửa cách nói', title: a, body: JSON.stringify({ wrong: a, right: b }) });
        continue;
      }
      if (!a || !b || !hasJapanese(a) || ['基本形', '使用方法', '行為をする人'].includes(a) || a.startsWith('よく使う')) continue;
      const r: KeigoRow = { base: a, sonkei: b, kenjo: k, teinei: t === '–' ? '' : t };
      rows.push({ kind: 'keigo', category: /^\p{Script=Han}+$/u.test(a) ? 'Danh từ' : 'Động từ', title: a, body: JSON.stringify(r) });
    }
  }
  const mail = wb.getWorksheet('MailPresentation');
  if (mail) {
    let category = 'Mail · giao tiếp';
    let cur: Row | null = null;
    for (const { c } of sheetRows(mail, [1, 2])) {
      const [title, body] = c;
      if (!title && !body) {
        if (cur) category = 'Mẫu câu khác';
        continue;
      }
      if (/^Cách xúc tiến meeting/i.test(title)) {
        category = 'Họp với khách';
        continue;
      }
      if (title && /^(決まる|捲る|Vることが)/.test(title)) category = 'Mẫu câu khác';
      if (!title && cur) {
        cur.body += `\n\n${body}`;
        continue;
      }
      if (!body || (/^https?:/.test(body) && !hasJapanese(body))) continue;
      let t = title.replace(/[\u200d\ufe0f]/g, '').replace(/^[\s✳*]+/u, '').replace(/\n+/g, ' ').trim();
      let b = body;
      if (/^【?Các cụm dùng thay thế/.test(t)) {
        // 8 rows share this title: the first body line names the topic
        const [first, ...rest] = body.split('\n');
        t = first.trim();
        b = rest.join('\n').trim();
      }
      cur = { kind: 'mail-article', category, title: t, body: b };
      rows.push(cur);
    }
  }
  const tpl = wb.getWorksheet('Bố cục email');
  if (tpl) {
    let cat = '';
    let cur: Row | null = null;
    for (const { no, c } of sheetRows(tpl, [3, 6, 11])) {
      if (no < 16) continue;
      const [type, name, line] = c;
      if (type) cat = type;
      if (name) {
        cur = { kind: 'mail-template', category: cat, title: fixTypos(name), body: '' };
        rows.push(cur);
      }
      if (cur && line) cur.body += (cur.body ? '\n' : '') + fixTypos(line);
    }
  }
  return rows.filter((r) => r.body.trim());
}

export function saveLessons(db: DB, rows: Row[]): number {
  db.transaction(() => {
    db.prepare('DELETE FROM lessons').run();
    const ins = db.prepare('INSERT INTO lessons (kind, category, title, body, ord) VALUES (?, ?, ?, ?, ?)');
    rows.forEach((r, i) => ins.run(r.kind, r.category, r.title, r.body, i));
  })();
  return rows.length;
}

export function listLessons(db: DB): Lesson[] {
  return db.prepare('SELECT id, kind, category, title, body FROM lessons ORDER BY ord').all() as Lesson[];
}

/** "なさる、される" / "（…の場合）いたす" / "貴社（きしゃ） 御社（おんしゃ）" → accepted forms (+ readings). */
export function keigoForms(cell: string): string[] {
  const out: string[] = [];
  for (const part of cell.split(/[、,・/]|\s+/)) {
    const readings = [...part.matchAll(/[（(]([\p{Script=Hiragana}ー]+)[）)]/gu)].map((m) => m[1]);
    const word = part.replace(/[（(][^）)]*[）)]/g, '').trim();
    if (word) out.push(word);
    out.push(...readings);
  }
  return [...new Set(out.filter(Boolean))];
}

const kana = async (s: string) => (await tokenize(normalizeJp(s))).map((t) => t.reading ?? t.surface).join('');

export async function checkKeigo(db: DB, lessonId: number, ask: 'sonkei' | 'kenjo' | 'right', answer: string) {
  const l = db.prepare('SELECT * FROM lessons WHERE id = ?').get(lessonId) as Lesson | undefined;
  if (!l) throw new Error('Không tìm thấy mục kính ngữ.');
  const body = JSON.parse(l.body) as Record<string, string>;
  const expected = body[ask] ?? '';
  const forms = ask === 'right' ? expected.split(/[、,]/).map((s) => s.trim()).filter(Boolean) : keigoForms(expected);
  const a = answer.trim();
  let ok = false;
  if (a) {
    const ak = await kana(a);
    for (const f of forms) if (normalizeJp(f) === normalizeJp(a) || (await kana(f)) === ak) ok = true;
  }
  if (!ok) {
    const label = ask === 'sonkei' ? 'tôn kính ngữ' : ask === 'kenjo' ? 'khiêm nhường ngữ' : 'cách nói đúng';
    recordMistakes(db, 'keigo', `${label} của 「${l.title}」`, [{ part: a || '(bỏ trống)', fix: forms[0] ?? expected, why: `Đáp án: ${expected}` }]);
  }
  return { ok, expected, title: ask === 'right' ? body.wrong || l.title : l.title };
}

/** AI: plain / casual work sentences to rewrite into business keigo. */
export function rewriteTasks(db: DB, aiDir: string, day: string, variant = 0): Promise<RewriteTask[]> {
  return cached(db, `rewrite-tasks:v1\n${day}\n${variant}`, async () => {
    const prompt = [
      'Tạo 5 bài tập chuyển câu sang kính ngữ cho BrSE/Comtor người Việt làm dự án phần mềm với khách Nhật.',
      'Mỗi bài là một câu tiếng Nhật thân mật / thể thường mà người học hay nói sai, cần viết lại thành câu lịch sự đúng mực để nói / gửi cho khách hàng hoặc cấp trên.',
      'Đa dạng: xin lỗi, nhờ vả, xác nhận, báo cáo, hỏi lịch, từ chối khéo; dùng 尊敬語 / 謙譲語 hay gặp (いたします, 申し上げる, 拝見, ご確認いただけますでしょうか, 承知いたしました…).',
      variant ? `Phiên bản ${variant + 1}: chọn câu khác các bản trước.` : '',
      'Trả về JSON: {"tasks": [{plain (câu thường tiếng Nhật), situation_vi (nói với ai, trong bối cảnh nào — tiếng Việt), hint_vi (gợi ý mẫu kính ngữ nên dùng — tiếng Việt, trích tiếng Nhật trong 「」)}]}',
    ]
      .filter(Boolean)
      .join('\n');
    const j = await askJson(prompt, aiDir, (x) => [...pluck(x.tasks, 'situation_vi'), ...pluck(x.tasks, 'hint_vi')]);
    return arr(j.tasks, (x) => ({ plain: str(x.plain), situation: str(x.situation_vi ?? x.situation), hint: str(x.hint_vi ?? x.hint) }), 6).filter((t) => t.plain);
  });
}

const VERD = ['correct', 'acceptable', 'wrong'] as const;
const verdictOf = (v: unknown) => ((VERD as readonly string[]).includes(str(v)) ? (str(v) as RewriteGrade['verdict']) : 'acceptable');
const score = (v: unknown) => Math.min(100, Math.max(0, Math.round(Number(v) || 0)));

export async function gradeRewrite(db: DB, aiDir: string, task: RewriteTask, answer: string): Promise<RewriteGrade> {
  const ans = answer.trim().slice(0, 300);
  if (!ans) throw new Error('Chưa nhập câu trả lời.');
  const g = await cached(db, `rewrite:v1\n${task.plain}\n${task.situation}\n${ans}`, async () => {
    const prompt = [
      'Người học viết lại câu thường thành câu kính ngữ dùng trong công việc. Hãy chấm.',
      `Câu gốc: 「${task.plain}」`,
      `Tình huống: ${task.situation}`,
      `Bài làm: 「${ans}」`,
      '',
      'Nguyên tắc: đúng nghĩa câu gốc, đúng ngữ pháp, mức kính ngữ phù hợp tình huống (không thiếu, không thừa kiểu 二重敬語) → đúng.',
      'Trả về JSON: verdict ("correct" | "acceptable" | "wrong"), score (0–100), corrected (sửa tối thiểu bài làm), natural (câu người Nhật hay dùng nhất trong tình huống), issues (tối đa 4, mỗi lỗi {part, fix, why_vi}), comment_vi (1–2 câu).',
      'Ví dụ: {"part":"直します","fix":"修正いたします","why_vi":"「直す」 là văn nói; với khách dùng khiêm nhường ngữ 「修正いたします」."}, "comment_vi":"Đúng nghĩa nhưng còn văn nói, thiếu kính ngữ."',
    ].join('\n');
    const r = await askJson(prompt, aiDir, (x) => [x.comment_vi, ...pluck(x.issues, 'why_vi')]);
    return {
      verdict: verdictOf(r.verdict),
      score: score(r.score),
      corrected: str(r.corrected),
      natural: str(r.natural),
      issues: arr(r.issues, (x) => ({ part: str(x.part), fix: str(x.fix), why: str(x.why_vi ?? x.why) }), 4),
      comment: str(r.comment_vi ?? r.comment),
    } satisfies RewriteGrade;
  });
  recordScore(db, 'keigo', g.score);
  if (g.verdict !== 'correct') recordMistakes(db, 'keigo', `Viết kính ngữ: 「${task.plain}」`, g.issues.length ? g.issues : [{ part: ans, fix: g.natural || g.corrected, why: g.comment }]);
  return g;
}

export async function gradeMail(db: DB, aiDir: string, situation: string, mail: string): Promise<MailGrade> {
  const text = mail.trim().slice(0, 3000);
  if (text.length < 10) throw new Error('Mail quá ngắn.');
  const g = await cached(db, `mail:v2\n${situation}\n${text}`, async () => {
    const prompt = [
      'Người học (BrSE/Comtor người Việt) viết mail công việc bằng tiếng Nhật gửi khách hàng Nhật. Hãy chấm.',
      `Tình huống: ${situation}`,
      'Mail:',
      text,
      '',
      'Bố cục chuẩn: 件名 → 宛名 (会社名 + 様) → 挨拶 (いつもお世話になっております) → 名乗り → 本文 (mục đích trước, 5W1H, dễ đọc) → 結び (よろしくお願いいたします) → 署名.',
      'Trả về JSON:',
      '- score (0–100), verdict ("correct" | "acceptable" | "wrong")',
      '- structure: mỗi phần của bố cục chuẩn {part (件名/宛名/挨拶/名乗り/本文/結び/署名), ok (true/false), comment_vi (ngắn, tiếng Việt)}',
      '- issues: tối đa 6 lỗi {part: đoạn viết sai trích NGUYÊN VĂN trong mail (không phải tên phần 件名/宛名…), fix: đoạn thay thế, why_vi} (ngữ pháp, kính ngữ, từ dùng sai, câu không tự nhiên)',
      '- comment_vi: 1–2 câu nhận xét chung',
      '- rewritten: toàn bộ mail đã sửa, giữ ý người học, tự nhiên như người Nhật viết (giữ xuống dòng)',
      'Ví dụ: {"part":"宛名","ok":false,"comment_vi":"「田中さん」 quá thân mật với khách — viết 「〇〇株式会社 田中様」."}, {"part":"ありがとう","fix":"何卒よろしくお願いいたします。","why_vi":"Kết thư nhờ vả dùng câu chào kết chuẩn, 「ありがとう」 là văn nói."}',
    ].join('\n');
    const r = await askJson(prompt, aiDir, (x) => [x.comment_vi, ...pluck(x.structure, 'comment_vi'), ...pluck(x.issues, 'why_vi')], 120_000);
    return {
      score: score(r.score),
      verdict: verdictOf(r.verdict),
      structure: arr(r.structure, (x) => ({ part: str(x.part), ok: !!x.ok, comment: str(x.comment_vi ?? x.comment) }), 8),
      issues: arr(r.issues, (x) => ({ part: str(x.part), fix: str(x.fix), why: str(x.why_vi ?? x.why) }), 6),
      comment: str(r.comment_vi ?? r.comment),
      rewritten: str(r.rewritten),
    } satisfies MailGrade;
  });
  recordScore(db, 'mail', g.score);
  recordMistakes(db, 'mail', `Mail: ${situation}`, g.issues);
  return g;
}

/** Grammar rewrite drill (受身 / 可能 / 使役 / 使役受身): same text or same reading as an accepted answer. */
export async function checkTransform(answers: string[], answer: string): Promise<{ ok: boolean }> {
  const a = normalizeJp(answer.trim());
  if (!a) return { ok: false };
  if (answers.some((x) => normalizeJp(x) === a)) return { ok: true };
  const ak = await kana(a);
  for (const x of answers) if ((await kana(x)) === ak) return { ok: true };
  return { ok: false };
}

export interface TransformItem {
  src: string;
  task: string;
  answers: string[];
}

/** AI second opinion when the answer differs from the listed ones (word order, other valid phrasing). */
export async function gradeTransform(db: DB, aiDir: string, item: TransformItem, answer: string): Promise<RewriteGrade> {
  const ans = answer.trim().slice(0, 300);
  if (!ans) throw new Error('Chưa nhập câu trả lời.');
  const g = await cached(db, `transform:v1\n${item.src}\n${item.task}\n${ans}`, async () => {
    const prompt = [
      'Bài tập viết lại câu tiếng Nhật (bị động 受身 / khả năng 可能 / sai khiến 使役 / bị động sai khiến 使役受身) cho người Việt làm IT. Hãy chấm.',
      `Câu gốc: 「${item.src}」`,
      `Yêu cầu: ${item.task}`,
      `Đáp án mẫu: ${item.answers.map((x) => `「${x}」`).join(' ')}`,
      `Bài làm: 「${ans}」`,
      '',
      'Nguyên tắc: đúng yêu cầu (đúng thể, đúng chủ ngữ), giữ nghĩa câu gốc, đúng chia động từ và trợ từ → đúng dù khác đáp án mẫu (đổi trật tự, bỏ chủ ngữ hiển nhiên). Dạng bỏ ら (見れる, 来れる) → acceptable, nhắc là văn nói.',
      'Trả về JSON: verdict ("correct" | "acceptable" | "wrong"), score (0–100), corrected (sửa tối thiểu bài làm), natural (câu tự nhiên nhất), issues (tối đa 4, mỗi lỗi {part, fix, why_vi}), comment_vi (1–2 câu).',
      'Ví dụ: {"part":"書かせました","fix":"書かされました","why_vi":"Chủ ngữ là 私 (bị bắt viết) nên phải dùng bị động sai khiến 「書かされる」."}',
    ].join('\n');
    const r = await askJson(prompt, aiDir, (x) => [x.comment_vi, ...pluck(x.issues, 'why_vi')]);
    return {
      verdict: verdictOf(r.verdict),
      score: score(r.score),
      corrected: str(r.corrected),
      natural: str(r.natural),
      issues: arr(r.issues, (x) => ({ part: str(x.part), fix: str(x.fix), why: str(x.why_vi ?? x.why) }), 4),
      comment: str(r.comment_vi ?? r.comment),
    } satisfies RewriteGrade;
  });
  if (g.verdict !== 'correct') recordMistakes(db, 'grammar', `Viết lại: 「${item.src}」 — ${item.task}`, g.issues.length ? g.issues : [{ part: ans, fix: item.answers[0], why: g.comment }]);
  return g;
}

/** P4 role-play: the AI plays a Japanese client / PM, corrects every learner turn, keeps the talk going. */
import type { Issue, Roleplay, RoleplayItem, RoleMessage, RoleSummary, Scenario, TurnFeedback } from '../shared/types';
import { AiError, arr, askJson, pluck, str } from './ai';
import type { DB } from './db';
import { recordMistakes, recordScore } from './mistakes';

export const SCENARIOS: Scenario[] = [
  { id: 'progress', title: 'Báo cáo tiến độ (đang chậm)', goal: 'Báo cáo tiến độ tuần cho PM phía khách: phần đã xong, phần chậm, lý do, đối sách và ngày hoàn thành mới.', partner: 'PM phía khách hàng Nhật (田中さん), lịch sự nhưng hỏi kỹ về rủi ro và lịch' },
  { id: 'spec', title: 'Hỏi lại spec chưa rõ', goal: 'Hỏi khách về điểm chưa rõ trong spec (điều kiện, trường hợp ngoại lệ), xác nhận lại cách hiểu và chốt cách làm.', partner: 'Người phụ trách nghiệp vụ phía khách (佐藤さん), trả lời nhưng đôi khi mơ hồ, cần hỏi lại' },
  { id: 'bug', title: 'Xin lỗi & báo cáo bug production', goal: 'Báo cáo bug xảy ra trên production: hiện tượng, phạm vi ảnh hưởng, nguyên nhân, cách xử lý tạm thời, biện pháp phòng tái phát; xin lỗi đúng mức.', partner: 'Trưởng nhóm phía khách (鈴木さん), không vui vì sự cố, hỏi dồn về ảnh hưởng và khi nào sửa xong' },
  { id: 'deadline', title: 'Xin lùi deadline', goal: 'Xin khách lùi ngày giao: giải thích lý do, đề xuất ngày mới và phương án (giao từng phần, tăng người), thuyết phục khách đồng ý.', partner: 'PM phía khách (田中さん), không muốn lùi lịch, đề nghị phương án khác' },
  { id: 'estimate', title: 'Giải thích estimate', goal: 'Giải thích con số estimate cho yêu cầu thay đổi: phạm vi, giả định, rủi ro; trả lời khi khách chê đắt và đề xuất cắt bớt phạm vi.', partner: 'Khách hàng phụ trách ngân sách (山本さん), thấy estimate cao, muốn giảm' },
  { id: 'meeting', title: 'Mở đầu họp định kỳ', goal: 'Mở đầu buổi họp online định kỳ: chào hỏi, xác nhận người tham dự và agenda, small talk ngắn rồi vào nội dung.', partner: 'Khách hàng Nhật (高橋さん) thân thiện, hay nói chuyện phiếm đầu buổi' },
  { id: 'qa', title: 'Nhắc khách trả lời Q&A', goal: 'Nhắc khách trả lời các câu hỏi Q&A đã gửi tuần trước (đang block công việc), lịch sự nhưng nêu rõ hạn cần câu trả lời.', partner: 'Người phụ trách phía khách (伊藤さん), bận, quên trả lời' },
];

export function scenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

const RULES = [
  'Vai của bạn nói tiếng Nhật business tự nhiên như người Nhật thật (です・ます, kính ngữ vừa phải), mỗi lượt 1–3 câu, không dài dòng.',
  'Mọi nhận xét, giải thích, gợi ý cho người học viết bằng TIẾNG VIỆT (chỉ trích tiếng Nhật trong 「」).',
].join('\n');

const transcript = (msgs: RoleMessage[]) =>
  msgs
    .slice(-16)
    .map((m) => `${m.role === 'ai' ? '相手' : '私'}: ${m.feedback && m.feedback.verdict !== 'good' && m.feedback.natural ? m.feedback.natural : m.jp}`)
    .join('\n');

function learnedWords(db: DB): string[] {
  return (db.prepare('SELECT word FROM notes WHERE introduced_at IS NOT NULL ORDER BY introduced_at DESC LIMIT 15').all() as { word: string }[]).map((r) => r.word);
}

function load(db: DB, id: number): Roleplay {
  const r = db.prepare('SELECT * FROM roleplays WHERE id = ?').get(id) as (Omit<Roleplay, 'messages' | 'summary'> & { messages: string; summary: string | null }) | undefined;
  if (!r) throw new Error('Không tìm thấy hội thoại.');
  return { ...r, messages: JSON.parse(r.messages) as RoleMessage[], summary: r.summary ? (JSON.parse(r.summary) as RoleSummary) : null };
}

function save(db: DB, r: Roleplay) {
  db.prepare('UPDATE roleplays SET messages = ?, summary = ?, brief = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(r.messages),
    r.summary ? JSON.stringify(r.summary) : null,
    r.brief,
    new Date().toISOString(),
    r.id,
  );
}

export function getRoleplay(db: DB, id: number) {
  return load(db, id);
}

export function listRoleplays(db: DB): RoleplayItem[] {
  return (db.prepare('SELECT id, scenario, title, messages, summary, created_at, updated_at FROM roleplays ORDER BY updated_at DESC LIMIT 30').all() as {
    id: number;
    scenario: string;
    title: string;
    messages: string;
    summary: string | null;
    created_at: string;
    updated_at: string;
  }[]).map((r) => ({
    id: r.id,
    scenario: r.scenario,
    title: r.title,
    turns: (JSON.parse(r.messages) as RoleMessage[]).filter((m) => m.role === 'me').length,
    score: r.summary ? (JSON.parse(r.summary) as RoleSummary).score : null,
    updated_at: r.updated_at,
  }));
}

/** New session: the AI invents the concrete facts (brief) and says the first line. */
export async function startRoleplay(db: DB, aiDir: string, scenarioId: string, custom = ''): Promise<Roleplay> {
  const sc = scenario(scenarioId);
  const goal = sc ? sc.goal : custom.trim();
  if (!goal) throw new Error('Nhập tình huống muốn luyện.');
  const partner = sc ? sc.partner : 'người Nhật phù hợp với tình huống (khách hàng / PM / đồng nghiệp)';
  const prompt = [
    'Chuẩn bị một bài đóng vai luyện hội thoại công việc cho BrSE/Comtor người Việt trong dự án phần mềm với khách Nhật.',
    `Nhiệm vụ của người học: ${goal}`,
    `Bạn sẽ đóng: ${partner}`,
    RULES,
    '',
    'Trả về JSON với các khoá:',
    '- brief_vi: 2–4 gạch đầu dòng (tiếng Việt, nối bằng \\n) nêu các dữ kiện cụ thể người học cần dùng (tên dự án, chức năng, con số, ngày tháng…) — bịa hợp lý',
    '- opening_jp: câu mở đầu của vai bạn để bắt đầu hội thoại (người học sẽ trả lời câu này)',
    '- opening_vi: dịch opening_jp',
    '- hint_vi: gợi ý ngắn người học nên trả lời thế nào',
  ].join('\n');
  const r = await askJson(prompt, aiDir, (x) => [x.brief_vi, x.hint_vi]);
  const opening = str(r.opening_jp);
  if (!opening) throw new AiError('Claude không tạo được câu mở đầu.');
  const title = sc ? sc.title : goal.slice(0, 60);
  const messages: RoleMessage[] = [{ role: 'ai', jp: opening, vi: str(r.opening_vi), hint: str(r.hint_vi) }];
  const id = Number(
    db.prepare('INSERT INTO roleplays (scenario, title, brief, messages) VALUES (?, ?, ?, ?)').run(sc ? sc.id : 'custom', title, str(r.brief_vi), JSON.stringify(messages))
      .lastInsertRowid,
  );
  if (!sc) db.prepare('UPDATE roleplays SET scenario = ? WHERE id = ?').run(`custom:${goal.slice(0, 300)}`, id);
  return load(db, id);
}

const goalOf = (r: Roleplay) => (r.scenario.startsWith('custom:') ? r.scenario.slice(7) : scenario(r.scenario)?.goal ?? r.title);
const partnerOf = (r: Roleplay) => scenario(r.scenario)?.partner ?? 'người Nhật phù hợp với tình huống';

const VERDICTS = ['good', 'ok', 'fix'] as const;

/** One learner turn → feedback on it + the partner's reply. */
export async function roleplayTurn(db: DB, aiDir: string, id: number, text: string): Promise<Roleplay> {
  const r = load(db, id);
  const said = text.trim().slice(0, 400);
  if (!said) throw new Error('Chưa nhập câu trả lời.');
  if (r.summary) throw new Error('Hội thoại đã kết thúc.');
  const prompt = [
    'Đóng vai luyện hội thoại công việc với người học (BrSE/Comtor người Việt).',
    `Bạn đóng: ${partnerOf(r)}`,
    `Nhiệm vụ của người học: ${goalOf(r)}`,
    r.brief ? `Dữ kiện tình huống:\n${r.brief}` : '',
    `Từ người học đang học (nếu tự nhiên thì dùng trong câu trả lời, không bắt buộc): ${learnedWords(db).join('、')}`,
    RULES,
    '',
    'Hội thoại đến giờ (相手 = bạn, 私 = người học):',
    transcript(r.messages),
    '',
    `Câu mới của người học: 「${said}」`,
    'Nếu người học viết bằng tiếng Việt (chưa biết nói), coi như họ hỏi cách nói: corrected và natural là câu tiếng Nhật nên nói, verdict "fix", rồi trả lời như thể họ đã nói câu đó.',
    '',
    'Trả về JSON với các khoá:',
    '- feedback: {verdict: "good" (đúng, tự nhiên) | "ok" (hiểu được, có lỗi nhỏ / chưa đủ lịch sự) | "fix" (sai hoặc không phù hợp), corrected (sửa tối thiểu, giữ ý người học), natural (cách nói tự nhiên của người Nhật trong tình huống này), issues: tối đa 3 lỗi {part, fix, why_vi}, comment_vi: 1 câu nhận xét}',
    '- reply_jp: câu trả lời tiếp theo của vai bạn (phản ứng thực tế: hỏi lại chi tiết, đưa thêm yêu cầu, đồng ý / không đồng ý)',
    '- reply_vi: dịch reply_jp',
    '- hint_vi: gợi ý ngắn người học nên nói gì tiếp',
    '- done: true nếu nhiệm vụ đã hoàn thành và hội thoại kết thúc tự nhiên (khi đó reply_jp là câu chào kết thúc)',
    'Ví dụ issues: {"part":"すみません","fix":"申し訳ございません","why_vi":"Báo lỗi với khách thì 「すみません」 quá nhẹ."}; comment_vi: "Ý đúng nhưng nên nói kết luận trước."',
  ]
    .filter((l) => l !== '')
    .join('\n');
  const j = await askJson(
    prompt,
    aiDir,
    (x) => {
      const fb = (x.feedback ?? {}) as Record<string, unknown>;
      return [fb.comment_vi, x.hint_vi, ...pluck(fb.issues, 'why_vi')];
    },
    120_000,
  );
  const f = (j.feedback ?? {}) as Record<string, unknown>;
  const verdict = (VERDICTS as readonly string[]).includes(str(f.verdict)) ? (str(f.verdict) as TurnFeedback['verdict']) : 'ok';
  const issues: Issue[] = arr(f.issues, (x) => ({ part: str(x.part), fix: str(x.fix), why: str(x.why_vi ?? x.why) }), 3);
  const feedback: TurnFeedback = { verdict, corrected: str(f.corrected), natural: str(f.natural), issues, comment: str(f.comment_vi ?? f.comment) };
  r.messages.push({ role: 'me', jp: said, feedback });
  const reply = str(j.reply_jp);
  if (reply) r.messages.push({ role: 'ai', jp: reply, vi: str(j.reply_vi), hint: j.done ? '' : str(j.hint_vi) });
  save(db, r);
  recordScore(db, 'roleplay', verdict === 'good' ? 100 : verdict === 'ok' ? 75 : 40);
  if (verdict !== 'good') {
    const lastAi = [...r.messages].reverse().find((m, i) => i > 0 && m.role === 'ai');
    recordMistakes(db, 'roleplay', lastAi ? `相手: ${lastAi.jp}` : r.title, issues.length ? issues : feedback.natural ? [{ part: said, fix: feedback.natural, why: feedback.comment }] : []);
  }
  return { ...r, done: !!j.done };
}

/** End the session: overall score, strengths, what to improve, phrases worth keeping. */
export async function finishRoleplay(db: DB, aiDir: string, id: number): Promise<Roleplay> {
  const r = load(db, id);
  if (r.summary) return r;
  if (!r.messages.some((m) => m.role === 'me')) throw new Error('Chưa nói câu nào.');
  const prompt = [
    'Đánh giá buổi luyện hội thoại công việc của người học (BrSE/Comtor người Việt).',
    `Nhiệm vụ: ${goalOf(r)}`,
    'Hội thoại (相手 = đối tác người Nhật, 私 = người học; câu của người học là nguyên văn):',
    r.messages.slice(-30).map((m) => `${m.role === 'ai' ? '相手' : '私'}: ${m.jp}`).join('\n'),
    '',
    'Trả về JSON với các khoá:',
    '- score: 0–100 (hoàn thành nhiệm vụ, đúng ngữ pháp, mức lịch sự, tự nhiên)',
    '- strengths_vi: 1–3 điểm làm tốt (tiếng Việt, cụ thể)',
    '- improve_vi: 1–3 điểm cần cải thiện (tiếng Việt, cụ thể, kèm cách nói đúng trong 「」)',
    '- phrases: 3–5 câu / cụm tiếng Nhật nên thuộc cho tình huống này, mỗi cái {jp, vi}',
  ].join('\n');
  const j = await askJson(prompt, aiDir, (x) => [...(Array.isArray(x.strengths_vi) ? x.strengths_vi : []), ...(Array.isArray(x.improve_vi) ? x.improve_vi : [])], 120_000);
  const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, 3) : []);
  r.summary = {
    score: Math.min(100, Math.max(0, Math.round(Number(j.score) || 0))),
    strengths: strs(j.strengths_vi ?? j.strengths),
    improve: strs(j.improve_vi ?? j.improve),
    phrases: arr(j.phrases, (x) => ({ jp: str(x.jp), vi: str(x.vi) }), 5).filter((p) => p.jp),
  };
  save(db, r);
  return r;
}

export function deleteRoleplay(db: DB, id: number) {
  db.prepare('DELETE FROM roleplays WHERE id = ?').run(id);
}

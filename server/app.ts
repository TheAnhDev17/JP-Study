import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { DictEntry, LookupResult, Note, SourceInfo, Token } from '../shared/types';
import { AiError, autofill, cachedExplain, cachedSentence, explain, explainSentence } from './ai';
import { addFullNote, addMined, checkWriting, enrichNote, fillMissing, glossWords, mine } from './features';
import { commit, preview } from './importFile';
import { checkKeigo, checkTransform, gradeMail, gradeRewrite, gradeTransform, listLessons, rewriteTasks } from './lessons';
import { type DrillFilter, drillHistory, logDrill, regradeDrill } from './drills';
import { deleteMistake, listMistakes, practiceMistake, recordMistakes, relearn, resolveMistake, weakWords } from './mistakes';
import { deleteRoleplay, finishRoleplay, getRoleplay, listRoleplays, roleplayTurn, SCENARIOS, startRoleplay } from './roleplay';
import { createSpeech } from './speech';
import { statsDetail } from './statsDetail';
import { aiTranslateSet, checkTranslation, giveUp, translateHistory, translateQueue, translateStats, type ReviewFilter } from './translate';
import { weekly } from './weekly';
import type { Sync } from './sync';
import { type DB, wordKey } from './db';
import { furigana, tokenize } from './nlp';
import { addNote, bankIndex, unwantNote, wantedList, wantNote, getNote, getSettings, gradeCard, introduce, newNotes, nextCard, pruneHistory, putSettings, sentencesOf, stats, studyDay } from './study';

export interface AppOptions {
  db: DB;
  dataDir: string;
  staticDir?: string;
  sync?: Sync;
  /** Restart the API (Electron shell restarts it on RESTART_CODE); absent → not supported. */
  restart?: () => void;
}

const tokenCache = new Map<string, Awaited<ReturnType<typeof tokenize>>>();
async function tokensOf(text: string) {
  let t = tokenCache.get(text);
  if (!t) {
    t = await tokenize(text);
    if (tokenCache.size > 5000) tokenCache.clear();
    tokenCache.set(text, t);
  }
  return t;
}

function dictLookup(db: DB, words: string[]): DictEntry[] {
  const ws = [...new Set(words.filter(Boolean))];
  if (!ws.length) return [];
  const q = ws.map(() => '?').join(',');
  return db
    .prepare(`SELECT word, reading, gloss FROM dict WHERE word IN (${q}) OR reading IN (${q}) ORDER BY (word IN (${q})) DESC, id LIMIT 5`)
    .all(...ws, ...ws, ...ws) as DictEntry[];
}

export function createApp({ db, dataDir, staticDir, sync, restart }: AppOptions) {
  const app = express();
  app.use(express.json({ limit: '200kb' }));
  const aiDir = path.join(dataDir, 'ai-sandbox');
  const api = express.Router();

  api.get('/stats', (_req, res) => res.json(stats(db)));
  api.get('/settings', (_req, res) => res.json(getSettings(db)));
  api.put('/settings', (req, res) => {
    const s = putSettings(db, req.body ?? {});
    if (req.body?.historyDays !== undefined) pruneHistory(db);
    res.json(s);
  });

  api.get('/new', (_req, res) => res.json(newNotes(db)));
  api.post('/notes/:id/introduce', async (req, res) => res.json(await introduce(db, Number(req.params.id))));

  api.get('/review/next', async (req, res) => {
    const avoid = req.query.avoid ? Number(req.query.avoid) : null;
    res.json({ card: await nextCard(db, avoid), stats: stats(db) });
  });
  api.post('/cards/:id/grade', (req, res) => res.json(gradeCard(db, Number(req.params.id), Number(req.body?.rating))));

  api.post('/tokenize', async (req, res) => {
    const text = String(req.body?.text ?? '').slice(0, 2000);
    const raw = await tokensOf(text);
    const idx = bankIndex(db, raw.flatMap((t) => [t.base, t.surface]));
    const tokens: Token[] = raw.map((t) => {
      const hit = idx.get(wordKey(t.base)) ?? idx.get(wordKey(t.surface));
      return { ...t, segs: furigana(t.surface, t.reading), known: !!hit?.known, inBank: !!hit };
    });
    res.json(tokens);
  });

  api.get('/lookup', (req, res) => {
    const text = String(req.query.text ?? '').trim();
    const base = String(req.query.base ?? '').trim();
    const sentence = String(req.query.sentence ?? '').trim();
    const keys = [...new Set([base, text].filter(Boolean).map(wordKey))];
    let bank: Note | null = null;
    for (const k of keys) {
      const r = db.prepare('SELECT id FROM notes WHERE key = ?').get(k) as { id: number } | undefined;
      if (r) {
        bank = getNote(db, r.id) ?? null;
        break;
      }
    }
    const out: LookupResult = { bank, dict: dictLookup(db, [base, text]), ai: cachedExplain(db, text, sentence) };
    res.json(out);
  });

  api.post('/gloss', async (req, res) => {
    const s = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
    const items = (Array.isArray(req.body?.items) ? (req.body.items as Record<string, unknown>[]) : []).slice(0, 40);
    res.json(await glossWords(db, aiDir, items.map((x) => ({ word: s(x?.word, 80), reading: s(x?.reading, 80), en: s(x?.en, 300) })).filter((x) => x.word)));
  });

  api.post('/explain', async (req, res) => {
    const text = String(req.body?.text ?? '').trim().slice(0, 200);
    const sentence = String(req.body?.sentence ?? '').trim().slice(0, 500);
    if (!text) return res.status(400).json({ error: 'Thiếu từ cần giải thích.' });
    res.json(await explain(db, aiDir, text, sentence));
  });

  api.get('/notes', (req, res) => {
    const q = String(req.query.q ?? '').trim();
    const source = String(req.query.source ?? '');
    const status = String(req.query.status ?? '');
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const where: string[] = [];
    const args: unknown[] = [];
    if (q) {
      where.push('(word LIKE ? OR reading LIKE ? OR meaning_vi LIKE ? OR meaning_en LIKE ? OR han_viet LIKE ?)');
      args.push(...Array(5).fill(`%${q}%`));
    }
    if (source) {
      where.push("(',' || tags || ',') LIKE ?");
      args.push(`%,${source},%`);
    }
    if (status === 'learned') where.push('introduced_at IS NOT NULL');
    if (status === 'new') where.push('introduced_at IS NULL');
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (db.prepare(`SELECT COUNT(*) n FROM notes ${w}`).get(...args) as { n: number }).n;
    const rows = db
      .prepare(
        `SELECT id, word, reading, han_viet, meaning_vi, meaning_en, usage, note, source, tags, rank, introduced_at, created_at,
           (SELECT COUNT(*) FROM sentences s WHERE s.note_id = notes.id) sentence_count
         FROM notes ${w} ORDER BY rank LIMIT 50 OFFSET ?`,
      )
      .all(...args, offset);
    res.json({ total, rows });
  });
  api.get('/notes/:id', (req, res) => {
    const n = getNote(db, Number(req.params.id));
    if (!n) return res.status(404).json({ error: 'Không tìm thấy từ.' });
    res.json({ ...n, sentences: sentencesOf(db, n.id) });
  });
  // a picked word without a Vietnamese meaning gets one from AI in the background
  const fill = () => void fillMissing(db, aiDir).then(() => tokenCache.clear());
  api.post('/notes', (req, res) => {
    res.json(addNote(db, req.body ?? {}));
    fill();
  });
  /** "Cần học hôm nay": learn today (beyond the quota) or, if learnt, review today. */
  api.get('/wanted', (_req, res) => {
    res.json(wantedList(db));
    fill();
  });
  api.post('/notes/:id/want', (req, res) => {
    res.json(wantNote(db, Number(req.params.id)));
    fill();
  });
  api.delete('/notes/:id/want', (req, res) => {
    unwantNote(db, Number(req.params.id));
    res.json({ ok: true });
  });

  api.get('/sources', (_req, res) => {
    const rows = db.prepare('SELECT tags, introduced_at FROM notes').all() as { tags: string; introduced_at: string | null }[];
    const m = new Map<string, SourceInfo>();
    for (const r of rows) {
      for (const t of r.tags.split(',').filter(Boolean)) {
        const s = m.get(t) ?? { source: t, total: 0, learned: 0 };
        s.total++;
        if (r.introduced_at) s.learned++;
        m.set(t, s);
      }
    }
    res.json([...m.values()]);
  });

  // ---- P3: speaking ----
  const speech = createSpeech(db, dataDir);
  api.get('/speech/status', (_req, res) => res.json(speech.status()));
  api.post('/speech/install', (req, res) => res.json(speech.install(req.body?.model ?? getSettings(db).speechModel)));
  api.get('/speech/queue', (_req, res) => res.json(speech.queue()));
  api.post('/speech/check', express.raw({ type: '*/*', limit: '20mb' }), async (req, res) => {
    const text = decodeURIComponent(String(req.headers['x-text'] ?? '')).slice(0, 300);
    if (!text) return res.status(400).json({ error: 'Thiếu câu mẫu.' });
    const sid = Number(req.headers['x-sentence-id']) || null;
    res.json(await speech.check(req.body as Buffer, text, sid));
  });

  api.post('/speech/transcribe', express.raw({ type: '*/*', limit: '20mb' }), async (req, res) => res.json(await speech.transcribe(req.body as Buffer)));

  // ---- P4: role-play, weekly dialogue, lessons, mistakes, stats ----
  api.get('/roleplay/scenarios', (_req, res) => res.json(SCENARIOS));
  api.get('/roleplay', (_req, res) => res.json(listRoleplays(db)));
  api.get('/roleplay/:id', (req, res) => res.json(getRoleplay(db, Number(req.params.id))));
  api.post('/roleplay', async (req, res) => res.json(await startRoleplay(db, aiDir, String(req.body?.scenario ?? ''), String(req.body?.custom ?? '').slice(0, 500))));
  api.post('/roleplay/:id/turn', async (req, res) => res.json(await roleplayTurn(db, aiDir, Number(req.params.id), String(req.body?.text ?? ''))));
  api.post('/roleplay/:id/finish', async (req, res) => res.json(await finishRoleplay(db, aiDir, Number(req.params.id))));
  api.delete('/roleplay/:id', (req, res) => {
    deleteRoleplay(db, Number(req.params.id));
    res.json({ ok: true });
  });

  api.get('/weekly', async (req, res) => res.json(await weekly(db, aiDir, Math.max(0, Math.min(50, Number(req.query.variant) || 0)))));

  api.get('/lessons', (_req, res) => res.json(listLessons(db)));
  api.post('/keigo/check', async (req, res) => {
    const ask = String(req.body?.ask);
    if (!['sonkei', 'kenjo', 'right'].includes(ask)) return res.status(400).json({ error: 'Loại câu hỏi không hợp lệ.' });
    const answer = String(req.body?.answer ?? '').slice(0, 100);
    const r = await checkKeigo(db, Number(req.body?.id), ask as 'sonkei' | 'kenjo' | 'right', answer);
    const label = { sonkei: '尊敬語 (đối phương làm)', kenjo: '謙譲語 (mình làm)', right: 'Nói lại cho đúng mực' }[ask as 'sonkei'];
    logDrill(db, { drill: 'keigo', grp: label, prompt: r.title, answer, result: r.ok ? 'correct' : answer.trim() ? 'wrong' : 'skip', model: r.expected });
    res.json(r);
  });
  api.get('/keigo/tasks', async (req, res) => {
    const day = studyDay(new Date(), getSettings(db).dayStartHour).start.toISOString().slice(0, 10);
    res.json(await rewriteTasks(db, aiDir, day, Math.max(0, Math.min(50, Number(req.query.variant) || 0))));
  });
  api.post('/keigo/grade', async (req, res) => {
    const t = req.body?.task ?? {};
    const task = { plain: String(t.plain ?? '').slice(0, 300), situation: String(t.situation ?? '').slice(0, 300), hint: '' };
    if (!task.plain) return res.status(400).json({ error: 'Thiếu câu gốc.' });
    const answer = String(req.body?.answer ?? '');
    const g = await gradeRewrite(db, aiDir, task, answer);
    logDrill(db, { ...g, drill: 'keigo-rewrite', grp: task.situation, prompt: task.plain, answer, result: g.verdict, model: '' });
    res.json(g);
  });
  const transformItem = (b: unknown) => {
    const t = (b ?? {}) as Record<string, unknown>;
    const answers = (Array.isArray(t.answers) ? t.answers : []).map((x) => String(x).slice(0, 300)).filter(Boolean).slice(0, 8);
    return { src: String(t.src ?? '').slice(0, 300), task: String(t.task ?? '').slice(0, 300), answers };
  };
  api.post('/grammar/check', async (req, res) => {
    const item = transformItem(req.body?.item);
    if (!item.answers.length) return res.status(400).json({ error: 'Thiếu đáp án.' });
    res.json(await checkTransform(item.answers, String(req.body?.answer ?? '').slice(0, 300)));
  });
  api.post('/grammar/grade', async (req, res) => {
    const item = transformItem(req.body?.item);
    if (!item.src || !item.answers.length) return res.status(400).json({ error: 'Thiếu câu gốc.' });
    res.json(await gradeTransform(db, aiDir, item, String(req.body?.answer ?? '')));
  });
  api.post('/mail/grade', async (req, res) => {
    const situation = String(req.body?.situation ?? '').trim().slice(0, 500);
    if (!situation) return res.status(400).json({ error: 'Chọn hoặc nhập tình huống.' });
    const mail = String(req.body?.mail ?? '');
    const g = await gradeMail(db, aiDir, situation, mail);
    logDrill(db, { drill: 'mail', prompt: situation, answer: mail, result: g.verdict, model: g.rewritten, comment: g.comment, issues: g.issues });
    res.json(g);
  });

  /** "Bài học › Lịch sử". Drills checked in the client report every answer here. */
  api.get('/drills', (req, res) => {
    const f = String(req.query.filter);
    res.json(drillHistory(db, String(req.query.drill ?? ''), (['wrong', 'right'].includes(f) ? f : 'all') as DrillFilter, Math.max(0, Number(req.query.offset) || 0)));
  });
  api.post('/drills', (req, res) => res.json({ id: logDrill(db, req.body ?? {}) }));
  api.put('/drills/:id', (req, res) => {
    regradeDrill(db, Number(req.params.id), req.body ?? {});
    res.json({ ok: true });
  });

  api.get('/mistakes', (req, res) => res.json(listMistakes(db, { status: String(req.query.status ?? ''), kind: String(req.query.kind ?? '') })));
  /** Client-checked drills (grammar quiz) report their misses here. */
  api.post('/mistakes', (req, res) => {
    const kind = String(req.body?.kind);
    if (kind !== 'grammar') return res.status(400).json({ error: 'Loại lỗi không hợp lệ.' });
    const s = (v: unknown) => String(v ?? '').slice(0, 400);
    res.json({ added: recordMistakes(db, kind, s(req.body?.context), [{ part: s(req.body?.wrong), fix: s(req.body?.fix), why: s(req.body?.why) }]) });
  });
  api.get('/mistakes/words', (_req, res) => res.json(weakWords(db)));
  api.post('/mistakes/words/:id/relearn', (req, res) => res.json({ cards: relearn(db, Number(req.params.id)) }));
  api.post('/mistakes/:id/practice', async (req, res) => res.json(await practiceMistake(db, Number(req.params.id), String(req.body?.answer ?? '').slice(0, 300))));
  api.post('/mistakes/:id/resolve', (req, res) => {
    resolveMistake(db, Number(req.params.id), req.body?.resolved !== false);
    res.json({ ok: true });
  });
  api.delete('/mistakes/:id', (req, res) => {
    deleteMistake(db, Number(req.params.id));
    res.json({ ok: true });
  });

  api.get('/translate/queue', (req, res) => res.json(translateQueue(db, req.query.source === 'bank' ? 'bank' : 'learned', Number(req.query.limit) || 10)));
  api.get('/translate/stats', (_req, res) => res.json(translateStats(db)));
  api.get('/translate/history', (req, res) => {
    const f = String(req.query.filter);
    const filter: ReviewFilter = f === 'weak' || f === 'giveup' ? f : 'all';
    res.json(translateHistory(db, filter, Number(req.query.offset) || 0));
  });
  api.post('/translate/ai', async (req, res) => {
    const level = ['short', 'medium', 'long'].includes(req.body?.level) ? req.body.level : 'medium';
    res.json(await aiTranslateSet(db, aiDir, String(req.body?.topic ?? ''), level));
  });
  api.post('/translate/:id/check', async (req, res) => res.json(await checkTranslation(db, aiDir, Number(req.params.id), String(req.body?.answer ?? ''))));
  api.post('/translate/:id/giveup', (req, res) => {
    giveUp(db, Number(req.params.id));
    res.json({ ok: true });
  });
  api.get('/stats/detail', (_req, res) => res.json(statsDetail(db)));

  // ---- P2 ----
  api.post('/cards/:id/check', async (req, res) => res.json(await checkWriting(db, aiDir, Number(req.params.id), String(req.body?.answer ?? ''))));
  api.post('/autofill', async (req, res) => {
    const word = String(req.body?.word ?? '').trim().slice(0, 80);
    if (!word) return res.status(400).json({ error: 'Nhập từ trước.' });
    res.json(await autofill(db, aiDir, word, String(req.body?.context ?? '').slice(0, 300)));
  });
  api.post('/notes/full', (req, res) => res.json(addFullNote(db, req.body ?? {})));
  api.post('/notes/:id/enrich', async (req, res) => {
    const r = await enrichNote(db, aiDir, Number(req.params.id));
    tokenCache.clear();
    res.json(r);
  });
  api.get('/sentence', (req, res) => res.json(cachedSentence(db, String(req.query.text ?? '').trim())));
  api.post('/sentence', async (req, res) => {
    const text = String(req.body?.text ?? '').trim().slice(0, 300);
    if (!text) return res.status(400).json({ error: 'Thiếu câu.' });
    res.json(await explainSentence(db, aiDir, text));
  });
  api.post('/mine', async (req, res) => res.json(await mine(db, String(req.body?.text ?? ''))));
  api.post('/mine/add', (req, res) => res.json({ added: addMined(db, Array.isArray(req.body?.items) ? req.body.items : []) }));
  api.post('/import/preview', express.raw({ type: '*/*', limit: '30mb' }), async (req, res) => {
    const name = decodeURIComponent(String(req.headers['x-filename'] ?? 'file.xlsx'));
    res.json(await preview(req.body as Buffer, name));
  });
  api.post('/import/commit', (req, res) => res.json(commit(db, req.body)));

  if (sync) {
    api.get('/sync', async (_req, res) => res.json(await sync.status()));
    api.post('/sync/push', async (req, res) => res.json(await sync.push(req.body?.force === true)));
    api.put('/sync/folder', async (req, res) => {
      const f = req.body?.folder;
      res.json(await sync.setFolder(typeof f === 'string' && f.trim() ? f : null));
    });
    api.post('/sync/google/auth', (req, res) => res.json(sync.googleAuth(String(req.body?.clientId ?? ''), String(req.body?.clientSecret ?? ''))));
    api.delete('/sync/google', async (_req, res) => res.json(await sync.disconnect()));
    // OAuth loopback redirect: Google sends the browser to http://127.0.0.1:<port>/?code=…&state=…
    app.get('/', async (req, res, next) => {
      if (!req.query.state) return next();
      const html = await sync.googleCallback(req.query as Record<string, unknown>);
      if (html === null) return next();
      res.type('html').send(html);
    });
    // Automatic pull (Electron shell): only when this machine has nothing unpushed. No forcePull, so startup
    // re-checks and a change made in between ends as a conflict instead of being overwritten.
    api.post('/sync/pull-auto', async (_req, res) => {
      const ok = !!restart && (await sync.status()).state === 'remote';
      res.json({ restarting: ok });
      if (ok) setTimeout(restart!, 200);
    });
    api.post('/sync/pull', (_req, res) => {
      if (!restart) return void res.status(400).json({ error: 'Chỉ làm được khi chạy trong app. Tắt rồi mở lại để tải bản mới.' });
      sync.requestPull();
      res.json({ restarting: true });
      setTimeout(restart, 200);
    });
  }
  app.use('/api', api);
  if (staticDir && fs.existsSync(staticDir)) app.use(express.static(staticDir));

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof AiError ? 502 : 400;
    res.status(status).json({ error: err.message || 'Lỗi không xác định.' });
  });
  return app;
}

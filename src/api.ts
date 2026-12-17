import type { DrillAttempt, SpeakItem, SpeechModelId, SpeechResult, SpeechStatus } from '../shared/types';
import type { SyncStatus, TranslateItem, TranslateReview, TranslateSource } from '../shared/types';
import type { Lesson, MailGrade, Mistake, RewriteGrade, RewriteTask, Roleplay, RoleplayItem, Scenario, StatsDetail, WeakWord, Weekly } from '../shared/types';
import type { Autofill, CardView, Explain, ImportField, ImportPreview, LookupResult, MineWord, Note, Sentence, SentenceExplain, Settings, SourceInfo, Stats, Token, WantedItem, WriteGrade } from '../shared/types';

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api${url}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? `Lỗi ${r.status}`);
  return j as T;
}

export type NoteFull = Note & { sentences: Sentence[] };

const tokenCache = new Map<string, Promise<Token[]>>();

export const api = {
  stats: () => req<Stats>('GET', '/stats'),
  settings: () => req<Settings>('GET', '/settings'),
  putSettings: (s: Partial<Settings>) => req<Settings>('PUT', '/settings', s),
  sync: () => req<SyncStatus>('GET', '/sync'),
  syncPush: (force = false) => req<SyncStatus>('POST', '/sync/push', { force }),
  syncFolder: (folder: string | null) => req<SyncStatus>('PUT', '/sync/folder', { folder }),
  syncGoogleAuth: (clientId: string, clientSecret: string) => req<{ url: string }>('POST', '/sync/google/auth', { clientId, clientSecret }),
  syncDisconnect: () => req<SyncStatus>('DELETE', '/sync/google'),
  /** Restarts the API with the shared copy; the window reloads by itself. */
  syncPull: () => req<{ restarting: boolean }>('POST', '/sync/pull', {}),
  newNotes: () => req<NoteFull[]>('GET', '/new'),
  introduce: (id: number) => req<{ cards: number }>('POST', `/notes/${id}/introduce`),
  next: (avoid: number | null) => req<{ card: CardView | null; stats: Stats }>('GET', `/review/next${avoid ? `?avoid=${avoid}` : ''}`),
  grade: (id: number, rating: number) => req<{ due: string }>('POST', `/cards/${id}/grade`, { rating }),
  tokenize: (text: string) => {
    let p = tokenCache.get(text);
    if (!p) {
      p = req<Token[]>('POST', '/tokenize', { text });
      p.catch(() => tokenCache.delete(text));
      tokenCache.set(text, p);
    }
    return p;
  },
  /** Drop cached tokens (known / inBank flags change after learning or adding a word). */
  clearTokens: () => tokenCache.clear(),
  lookup: (text: string, base: string, sentence: string) =>
    req<LookupResult>('GET', `/lookup?${new URLSearchParams({ text, base, sentence })}`),
  /** Short Vietnamese meanings (≤ 40 words per call). */
  gloss: (items: { word: string; reading?: string; en?: string }[]) => req<Record<string, string>>('POST', '/gloss', { items }),
  explain: (text: string, sentence: string) => req<Explain>('POST', '/explain', { text, sentence }),
  notes: (p: { q?: string; source?: string; status?: string; offset?: number }) =>
    req<{ total: number; rows: (Note & { sentence_count: number })[] }>(
      'GET',
      `/notes?${new URLSearchParams(Object.entries(p).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))}`,
    ),
  note: (id: number) => req<NoteFull>('GET', `/notes/${id}`),
  addNote: (b: Record<string, unknown>) => req<Note>('POST', '/notes', b),
  want: (id: number) => req<Note>('POST', `/notes/${id}/want`),
  unwant: (id: number) => req<{ ok: true }>('DELETE', `/notes/${id}/want`),
  wanted: () => req<WantedItem[]>('GET', '/wanted'),
  sources: () => req<SourceInfo[]>('GET', '/sources'),
  check: (cardId: number, answer: string) => req<WriteGrade>('POST', `/cards/${cardId}/check`, { answer }),
  autofill: (word: string, context = '') => req<Autofill>('POST', '/autofill', { word, context }),
  addFull: (b: Record<string, unknown>) => req<Note>('POST', '/notes/full', b),
  enrich: (id: number) => req<NoteFull>('POST', `/notes/${id}/enrich`),
  sentenceCached: (text: string) => req<SentenceExplain | null>('GET', `/sentence?${new URLSearchParams({ text })}`),
  sentence: (text: string) => req<SentenceExplain>('POST', '/sentence', { text }),
  mine: (text: string) => req<{ sentences: string[]; words: MineWord[] }>('POST', '/mine', { text }),
  mineAdd: (items: { base: string; reading?: string | null; gloss?: string | null; sentence?: string }[]) =>
    req<{ added: number }>('POST', '/mine/add', { items }),
  importPreview: async (file: File) => {
    const r = await fetch('/api/import/preview', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', 'x-filename': encodeURIComponent(file.name) },
      body: file,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j as { error?: string }).error ?? `Lỗi ${r.status}`);
    return j as ImportPreview;
  },
  speechStatus: () => req<SpeechStatus>('GET', '/speech/status'),
  speechInstall: (model: SpeechModelId) => req<SpeechStatus>('POST', '/speech/install', { model }),
  speechQueue: () => req<SpeakItem[]>('GET', '/speech/queue'),
  speechCheck: async (wav: Blob, text: string, sentenceId?: number) => {
    const r = await fetch('/api/speech/check', {
      method: 'POST',
      headers: { 'content-type': 'audio/wav', 'x-text': encodeURIComponent(text), ...(sentenceId ? { 'x-sentence-id': String(sentenceId) } : {}) },
      body: wav,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j as { error?: string }).error ?? `Lỗi ${r.status}`);
    return j as SpeechResult;
  },
  transcribe: async (wav: Blob) => {
    const r = await fetch('/api/speech/transcribe', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wav });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j as { error?: string }).error ?? `Lỗi ${r.status}`);
    return j as { text: string; ms: number };
  },
  scenarios: () => req<Scenario[]>('GET', '/roleplay/scenarios'),
  roleplays: () => req<RoleplayItem[]>('GET', '/roleplay'),
  roleplay: (id: number) => req<Roleplay>('GET', `/roleplay/${id}`),
  startRoleplay: (scenario: string, custom = '') => req<Roleplay>('POST', '/roleplay', { scenario, custom }),
  turn: (id: number, text: string) => req<Roleplay>('POST', `/roleplay/${id}/turn`, { text }),
  finishRoleplay: (id: number) => req<Roleplay>('POST', `/roleplay/${id}/finish`),
  deleteRoleplay: (id: number) => req<{ ok: true }>('DELETE', `/roleplay/${id}`),
  weekly: (variant: number) => req<Weekly & { week: string; variant: number }>('GET', `/weekly?variant=${variant}`),
  lessons: () => req<Lesson[]>('GET', '/lessons'),
  keigoCheck: (id: number, ask: 'sonkei' | 'kenjo' | 'right', answer: string) => req<{ ok: boolean; expected: string }>('POST', '/keigo/check', { id, ask, answer }),
  keigoTasks: (variant: number) => req<RewriteTask[]>('GET', `/keigo/tasks?variant=${variant}`),
  keigoGrade: (task: RewriteTask, answer: string) => req<RewriteGrade>('POST', '/keigo/grade', { task, answer }),
  grammarCheck: (item: { src: string; task: string; answers: string[] }, answer: string) => req<{ ok: boolean }>('POST', '/grammar/check', { item, answer }),
  grammarGrade: (item: { src: string; task: string; answers: string[] }, answer: string) => req<RewriteGrade>('POST', '/grammar/grade', { item, answer }),
  drillHistory: (drill: string, filter: 'all' | 'wrong' | 'right', offset = 0) =>
    req<{ all: number; right: number; wrong: number; items: DrillAttempt[] }>('GET', `/drills?${new URLSearchParams({ drill, filter, offset: String(offset) })}`),
  logDrill: (b: Pick<DrillAttempt, 'drill' | 'grp' | 'prompt' | 'answer' | 'result' | 'model' | 'explain'> & { vi?: string }) => req<{ id: number }>('POST', '/drills', b),
  regradeDrill: (id: number, g: RewriteGrade) => req<{ ok: true }>('PUT', `/drills/${id}`, { ...g, result: g.verdict }),
  mailGrade: (situation: string, mail: string) => req<MailGrade>('POST', '/mail/grade', { situation, mail }),
  mistakes: (status: string, kind = '') => req<Mistake[]>('GET', `/mistakes?${new URLSearchParams({ status, kind })}`),
  recordMistake: (b: { kind: 'grammar'; context: string; wrong: string; fix: string; why: string }) => req<{ added: number }>('POST', '/mistakes', b),
  weakWords: () => req<WeakWord[]>('GET', '/mistakes/words'),
  relearn: (noteId: number) => req<{ cards: number }>('POST', `/mistakes/words/${noteId}/relearn`),
  practiceMistake: (id: number, answer: string) => req<{ ok: boolean; mistake: Mistake }>('POST', `/mistakes/${id}/practice`, { answer }),
  resolveMistake: (id: number, resolved: boolean) => req<{ ok: true }>('POST', `/mistakes/${id}/resolve`, { resolved }),
  deleteMistake: (id: number) => req<{ ok: true }>('DELETE', `/mistakes/${id}`),
  translateQueue: (source: Exclude<TranslateSource, 'ai'>) => req<TranslateItem[]>('GET', `/translate/queue?source=${source}`),
  translateHistory: (filter: 'all' | 'weak' | 'giveup', offset = 0) => req<{ total: number; items: TranslateReview[] }>('GET', `/translate/history?filter=${filter}&offset=${offset}`),
  translateAi: (topic: string, level: 'short' | 'medium' | 'long') => req<TranslateItem[]>('POST', '/translate/ai', { topic, level }),
  translateCheck: (id: number, answer: string) => req<WriteGrade & { model: string }>('POST', `/translate/${id}/check`, { answer }),
  translateGiveUp: (id: number) => req<{ ok: true }>('POST', `/translate/${id}/giveup`),
  statsDetail: () => req<StatsDetail>('GET', '/stats/detail'),
  importCommit: (b: { id: string; sheet: string; header: boolean; mapping: Record<string, ImportField | ''>; tag: string }) =>
    req<{ added: number; merged: number; sentences: number; rows: number; tag: string }>('POST', '/import/commit', b),
};

export const SOURCE_LABEL: Record<string, string> = {
  'it-core': 'IT lõi (có câu ví dụ)',
  'it-onjob': 'IT on job',
  'it-terms': 'Thuật ngữ IT',
  bjt: 'BJT',
  'short-thread': 'Short thread',
  mine: 'Tự thêm',
};

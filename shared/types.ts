export type CardType = 'recognize' | 'cloze' | 'write';

export interface Note {
  id: number;
  word: string;
  reading: string | null;
  han_viet: string | null;
  meaning_vi: string | null;
  meaning_en: string | null;
  usage: string | null;
  note: string | null;
  source: string;
  tags: string;
  rank: number;
  introduced_at: string | null;
  /** picked for "Cần học hôm nay" */
  wanted_at?: string | null;
  created_at: string;
}

export interface Sentence {
  id: number;
  note_id: number | null;
  jp: string;
  vi: string | null;
  source: string;
  ai: number;
}

export interface Span {
  start: number;
  end: number;
}

export interface CardView {
  id: number;
  type: CardType;
  state: number;
  reps: number;
  ahead: boolean;
  note: Note;
  sentences: Sentence[];
  cloze: (Sentence & { span: Span }) | null;
  /** writing card: translate `vi` back into Japanese (`jp` = model answer) */
  write: Sentence | null;
  /** rating 1..4 → human interval */
  previews: Record<1 | 2 | 3 | 4, string>;
}

export interface Stats {
  dueNow: number;
  /** part of dueNow: already answered once, back after a few minutes (learning step) */
  dueRepeat: number;
  dueToday: number;
  learning: number;
  newRemaining: number;
  newToday: number;
  newPerDay: number;
  /** picked words not learnt yet (included in newRemaining) */
  wanted: number;
  reviewsToday: number;
  learned: number;
  bank: number;
  streak: number;
  nextDue: string | null;
}

export interface Settings {
  newPerDay: number;
  reminderTime: string; // HH:MM, '' = off
  furigana: 'all' | 'unknown' | 'none';
  voice: string;
  rate: number;
  dayStartHour: number;
  practiceWrite: boolean;
  /** delete exercise / translation history older than this many days; 0 = keep everything */
  historyDays: number;
  /** Electron accelerator for lookup-anywhere */
  hotkey: string;
  /** whisper.cpp model id for speaking practice */
  speechModel: SpeechModelId;
}

export interface FuriSeg {
  text: string;
  rt?: string;
}

export interface Token {
  surface: string;
  start: number;
  end: number;
  reading: string | null; // hiragana
  base: string;
  pos: string;
  segs: FuriSeg[];
  /** in bank and its recognize card is in Review state */
  known: boolean;
  inBank: boolean;
}

export interface DictEntry {
  word: string;
  reading: string;
  gloss: string;
}

export interface Explain {
  base: string;
  reading: string;
  han_viet: string;
  meaning_vi: string;
  explanation: string;
  example_jp: string;
  example_vi: string;
}

export interface LookupResult {
  bank: Note | null;
  dict: DictEntry[];
  ai: Explain | null;
}

export interface SourceInfo {
  source: string;
  total: number;
  learned: number;
}

export interface WriteGrade {
  verdict: 'correct' | 'acceptable' | 'wrong';
  score: number; // 0–100
  meaning_ok: boolean;
  uses_target: boolean;
  corrected: string; // learner sentence with minimal fixes
  natural: string; // natural business version
  issues: { part: string; fix: string; why: string }[];
  comment: string;
  suggested: 1 | 2 | 3 | 4;
  exact?: boolean; // matched the model answer without AI
}

export interface Autofill {
  word: string;
  reading: string;
  han_viet: string;
  meaning_vi: string;
  meaning_en: string;
  usage: string;
  examples: { jp: string; vi: string }[];
}

export interface SentenceExplain {
  natural_vi: string;
  literal_vi: string;
  parts: { jp: string; reading: string; meaning: string }[];
  grammar: { pattern: string; explain: string }[];
  politeness: string;
  alternatives: { jp: string; vi: string; note: string }[];
}

export interface ImportSheet {
  name: string;
  rows: number;
  sample: string[][]; // first rows, every cell as text
  columns: number;
}

export interface ImportPreview {
  id: string;
  file: string;
  sheets: ImportSheet[];
}

export type ImportField = 'word' | 'reading' | 'han_viet' | 'meaning_vi' | 'meaning_en' | 'usage' | 'note' | 'example_jp' | 'example_vi' | 'examples';

export interface MineWord {
  base: string;
  surface: string;
  reading: string | null;
  pos: string;
  count: number;
  sentence: string;
  status: 'learned' | 'queued' | 'unknown';
  /** JMdict gloss (English): input for the Vietnamese translation, shown only when AI is unavailable */
  gloss: string | null;
  /** meaning in the bank */
  meaning: string | null;
  noteId: number | null;
}

export type SpeechModelId = 'base-q5_1' | 'small-q5_1' | 'large-v3-turbo-q5_0';

export interface SpeechModelInfo {
  id: SpeechModelId;
  label: string;
  mb: number;
  installed: boolean;
}

export interface SpeechStatus {
  ready: boolean; // binary + selected model installed
  binary: boolean;
  model: SpeechModelId;
  models: SpeechModelInfo[];
  job: { step: 'binary' | 'model'; model: SpeechModelId; received: number; total: number; error: string | null; done: boolean } | null;
}

export interface SpeechToken {
  surface: string;
  kana: string;
  /** share of this token's kana heard correctly */
  ok: number;
}

export interface SpeechResult {
  transcript: string;
  heardKana: string;
  targetKana: string;
  score: number; // 0–100
  tokens: SpeechToken[];
  ms: number;
}

export interface SpeakItem {
  id: number;
  jp: string;
  vi: string | null;
  word: string;
  attempts: number;
  best: number | null;
}

// ---- P4 ----

export type MistakeKind = 'write' | 'speak' | 'roleplay' | 'keigo' | 'mail' | 'grammar';

export interface Mistake {
  id: number;
  kind: MistakeKind;
  context: string;
  wrong: string;
  fix: string;
  why: string;
  count: number;
  created_at: string;
  last_at: string;
  resolved_at: string | null;
}

export interface WeakWord {
  id: number;
  word: string;
  reading: string | null;
  meaning_vi: string | null;
  fails: number;
  last_fail: string;
}

export interface Issue {
  part: string;
  fix: string;
  why: string;
}

export interface TurnFeedback {
  verdict: 'good' | 'ok' | 'fix';
  corrected: string;
  natural: string;
  issues: Issue[];
  comment: string;
}

export interface RoleMessage {
  role: 'ai' | 'me';
  jp: string;
  vi?: string;
  feedback?: TurnFeedback;
  hint?: string;
}

export interface Scenario {
  id: string;
  title: string;
  /** what the learner has to do (Vietnamese) */
  goal: string;
  /** who the AI plays */
  partner: string;
}

export interface RoleSummary {
  score: number;
  strengths: string[];
  improve: string[];
  phrases: { jp: string; vi: string }[];
}

export interface Roleplay {
  id: number;
  scenario: string;
  title: string;
  brief: string;
  messages: RoleMessage[];
  summary: RoleSummary | null;
  created_at: string;
  updated_at: string;
  /** set on a turn result: the partner closed the conversation */
  done?: boolean;
}

export interface RoleplayItem {
  id: number;
  scenario: string;
  title: string;
  turns: number;
  score: number | null;
  updated_at: string;
}

export interface Weekly {
  title: string;
  situation: string;
  lines: { speaker: string; jp: string; vi: string }[];
  words: { word: string; reading: string | null; meaning_vi: string | null }[];
  questions: { q: string; options: string[]; answer: number; explain: string }[];
}

export interface KeigoRow {
  base: string;
  sonkei: string;
  kenjo: string;
  teinei: string;
}

export interface Lesson {
  id: number;
  kind: 'keigo' | 'keigo-fix' | 'mail-article' | 'mail-template';
  category: string;
  title: string;
  body: string;
}

export interface RewriteTask {
  plain: string;
  situation: string;
  hint: string;
}

export interface RewriteGrade {
  verdict: 'correct' | 'acceptable' | 'wrong';
  score: number;
  corrected: string;
  natural: string;
  issues: Issue[];
  comment: string;
}

export interface MailGrade {
  score: number;
  verdict: 'correct' | 'acceptable' | 'wrong';
  structure: { part: string; ok: boolean; comment: string }[];
  issues: Issue[];
  comment: string;
  rewritten: string;
}

export interface DayCount {
  day: string; // YYYY-MM-DD (study day, local)
  reviews: number;
  again: number;
  newWords: number;
  speak: number;
}

export interface StatsDetail {
  days: DayCount[];
  forecast: { day: string; due: number }[];
  cards: { new: number; learning: number; young: number; mature: number };
  retention30: number | null;
  reviewsTotal: number;
  speakAvg30: number | null;
  speakCount30: number;
  writeAvg30: number | null;
  writeCount30: number;
  roleplays: number;
  mistakesOpen: number;
}

export type TranslateSource = 'learned' | 'bank' | 'ai';

export interface TranslateItem {
  id: number;
  vi: string;
  /** model answer (shown after grading) */
  jp: string;
  /** key words: the note of a bank sentence, or AI hints */
  hints: { jp: string; reading: string | null; vi: string | null }[];
  attempts: number;
  best: number | null;
}

export const TRANSLATE_TOPICS = [
  'Báo cáo tiến độ',
  'Bug / sự cố production',
  'Họp với khách',
  'Hỏi lại / xác nhận spec',
  'Chat Slack / Backlog với khách',
  'Xin lỗi & đề xuất phương án',
  'Ước lượng / lịch trình',
  'Review code / test',
] as const;

/** off: chưa bật · missing: không thấy thư mục · offline: không tới được Google · auth: cần đăng nhập lại
 *  ok: khớp · pending: máy này có thay đổi chưa đẩy · remote: bản chung mới hơn · conflict: cả hai cùng đổi từ lần đồng bộ trước */
export type SyncState = 'off' | 'missing' | 'offline' | 'auth' | 'ok' | 'pending' | 'remote' | 'conflict';
export interface SyncStatus {
  state: SyncState;
  /** Nơi lưu bản chung đang dùng (null = chưa bật). */
  mode: 'gdrive' | 'folder' | null;
  folder: string | null;
  /** Client đã nhập (giữ lại khi ngắt kết nối để đăng nhập lại nhanh); secret không trả về. */
  google: { clientId: string; email: string | null; connected: boolean } | null;
  device: string;
  remote: { device: string; savedAt: string } | null;
  lastPush: string | null;
  lastPull: string | null;
  note: string;
  suggestions: string[];
}

/** Entry of "Cần học hôm nay". */
export interface WantedItem {
  id: number;
  word: string;
  reading: string | null;
  meaning: string | null;
  /** false: no Vietnamese meaning yet (AI is filling it), `meaning` is the English one or null. */
  vi: boolean;
  status: 'new' | 'learned' | 'review';
  /** cards of this note still due now */
  due: number;
}

export type DrillKind = 'nuance' | 'transform' | 'particle' | 'keigo' | 'keigo-rewrite' | 'mail';
export type DrillResult = 'correct' | 'acceptable' | 'wrong' | 'skip';
/** One answered exercise of "Bài học" (snapshot of the question included). */
export interface DrillAttempt {
  id: number;
  at: string;
  drill: DrillKind;
  /** sub-group shown to the learner, e.g. "Bị động vs tự động từ" */
  grp: string;
  prompt: string;
  answer: string;
  result: DrillResult;
  model: string;
  vi: string;
  explain: string;
  corrected: string;
  natural: string;
  comment: string;
  issues: Issue[];
}

/** One past translation for "Xem lại bài dịch". */
export interface TranslateReview {
  id: number;
  sentenceId: number;
  at: string;
  via: 'translate' | 'card';
  vi: string;
  model: string;
  /** '' = gave up */
  answer: string;
  score: number;
  verdict: 'correct' | 'acceptable' | 'wrong';
  /** '' when the answer matched the model (or no AI grade was kept) */
  corrected: string;
  natural: string;
  issues: Issue[];
  comment: string;
}

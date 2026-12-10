import { describe, expect, it } from 'vitest';
import { cleanTranscript, compareSpeech } from '../server/speech';

describe('speech compare', () => {
  it('perfect reading → 100, every word ok', async () => {
    const r = await compareSpeech('影響範囲を洗い出します。', '影響範囲を洗い出します');
    expect(r.score).toBe(100);
    expect(r.tokens.filter((t) => t.kana).every((t) => t.ok === 1)).toBe(true);
  });
  it('same sound written differently still counts (kana vs kanji)', async () => {
    const r = await compareSpeech('仕様を確認してください。', 'しようをかくにんしてください');
    expect(r.score).toBe(100);
  });
  it('a wrong word is flagged on that word only', async () => {
    const r = await compareSpeech('影響範囲を洗い出します。', '影響範囲を洗います');
    expect(r.score).toBeLessThan(90);
    const bad = r.tokens.filter((t) => t.kana && t.ok < 0.8).map((t) => t.surface);
    expect(bad.join('')).toContain('出し');
    expect(r.tokens.find((t) => t.surface === '影響')?.ok).toBe(1);
  });
  it('nothing heard → 0', async () => {
    expect((await compareSpeech('確認します。', '')).score).toBe(0);
  });
  it('whisper output cleanup', () => {
    expect(cleanTranscript('\n 影響範囲を (音楽)\n洗い出します。[BLANK_AUDIO]\n')).toBe('影響範囲を洗い出します。');
  });
});

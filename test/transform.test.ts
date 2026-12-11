import { describe, expect, it } from 'vitest';
import { checkTransform } from '../server/lessons';
import { KIND_LABEL, TRANSFORM, type TransformKind } from '../src/data/transform';

describe('grammar rewrite drill', () => {
  it('has ≥ 20 items per form, unique sources, model answer first', () => {
    for (const k of Object.keys(KIND_LABEL) as TransformKind[]) expect(TRANSFORM.filter((q) => q.kind === k).length).toBeGreaterThanOrEqual(20);
    expect(new Set(TRANSFORM.map((q) => q.src)).size).toBe(TRANSFORM.length);
    expect(TRANSFORM.length).toBe(80);
    for (const q of TRANSFORM) {
      expect(q.answers.length).toBeGreaterThan(0);
      expect(q.answers[0]).not.toBe(q.src);
      expect(q.vi).toMatch(/\p{L}/u);
    }
  });

  it('accepts listed answers, punctuation-free and kana spellings; rejects the wrong form', async () => {
    const ans = ['私は上司に毎日日報を書かされます。', '私は上司に毎日日報を書かせられます。'];
    expect(await checkTransform(ans, '私は上司に毎日日報を書かせられます')).toEqual({ ok: true });
    expect(await checkTransform(ans, 'わたしはじょうしにまいにちにっぽうをかかされます。')).toEqual({ ok: true });
    expect(await checkTransform(ans, '私は上司に毎日日報を書かれます。')).toEqual({ ok: false });
    expect(await checkTransform(ans, '  ')).toEqual({ ok: false });
  });
});

import { GROUP_LABEL, NUANCE, type NuanceGroup } from '../src/data/nuance';

describe('nuance quiz', () => {
  it('has 8 situations per group, 3 distinct options each', () => {
    for (const g of Object.keys(GROUP_LABEL) as NuanceGroup[]) expect(NUANCE.filter((q) => q.group === g).length).toBe(8);
    for (const q of NUANCE) {
      expect(new Set(q.options).size).toBe(3);
      expect(q.answer).toBe(0);
    }
  });
});

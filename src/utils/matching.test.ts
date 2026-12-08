import { describe, expect, it } from 'vitest';
import { PHRASES } from '../data/phrases';
import {
  comparePhraseWords,
  computeWordDiff,
  generateHint,
  isAnswerCorrect,
  normalizeForComparison,
} from './matching';

describe('PHRASES dataset integrity', () => {
  it('contains all 300 unique phrases numbered 1..300', () => {
    expect(PHRASES).toHaveLength(300);
    const ids = new Set<number>();
    for (const p of PHRASES) {
      expect(p.zh.trim().length).toBeGreaterThan(0);
      expect(p.en.trim().length).toBeGreaterThan(0);
      expect(p.category.trim().length).toBeGreaterThan(0);
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
    }
    for (let i = 1; i <= 300; i++) {
      expect(ids.has(i)).toBe(true);
    }
  });
});

describe('normalizeForComparison & isAnswerCorrect', () => {
  it('ignores case and extra whitespace', () => {
    expect(isAnswerCorrect('  meet   THE   demand ', 'Meet the demand')).toBe(true);
    expect(isAnswerCorrect('gross domestic product', 'Gross Domestic Product')).toBe(true);
  });

  it('normalizes curly apostrophes and spaces around hyphens', () => {
    expect(normalizeForComparison("the system of people’s congresses")).toBe(
      "the system of people's congresses",
    );
    expect(isAnswerCorrect('reform and opening - up', 'reform and opening-up')).toBe(true);
  });

  it('tolerates ellipses typed as ... or omitted as spaces', () => {
    const expected = 'on the one hand...on the other hand...';
    expect(isAnswerCorrect('on the one hand...on the other hand...', expected)).toBe(true);
    expect(isAnswerCorrect('on the one hand on the other hand', expected)).toBe(true);
    expect(isAnswerCorrect('on the one hand…on the other hand…', expected)).toBe(true);
  });

  it('rejects empty or wrong answers', () => {
    expect(isAnswerCorrect('   ', 'economic growth')).toBe(false);
    expect(isAnswerCorrect('economic grow', 'economic growth')).toBe(false);
  });
});

describe('generateHint', () => {
  it('reveals first letter of each word while preserving hyphens and ellipses at level 1', () => {
    expect(generateHint('reform and opening-up', 1)).toBe('r_____ a__ o______-u_');
    expect(generateHint("people's congresses", 1)).toBe("p_____'s c_________");
    expect(generateHint('is...rather than', 1)).toBe('i_...r_____ t___');
  });

  it('reveals first 2 letters for words >= 4 chars at level 2', () => {
    expect(generateHint('reform and opening-up', 2)).toBe('re____ a__ op_____-u_');
    expect(generateHint('a moderately prosperous society', 2)).toBe('a mo________ pr________ so_____');
  });
});

describe('computeWordDiff', () => {
  it('marks matching, wrong, missing, and extra words cleanly', () => {
    const diff = computeWordDiff('living standard of people', 'living standards of the people');
    expect(diff).toEqual([
      { text: 'living', type: 'match' },
      { text: 'standard', type: 'wrong' },
      { text: 'standards', type: 'missing' },
      { text: 'of', type: 'match' },
      { text: 'the', type: 'missing' },
      { text: 'people', type: 'match' },
    ]);
  });

  it('marks extra user words', () => {
    const diff = computeWordDiff('very economic growth', 'economic growth');
    expect(diff).toEqual([
      { text: 'very', type: 'extra' },
      { text: 'economic', type: 'match' },
      { text: 'growth', type: 'match' },
    ]);
  });
});

describe('comparePhraseWords', () => {
  it('marks 1 correct and 1 wrong word in a two-word phrase', () => {
    const res = comparePhraseWords('economic grow', 'economic growth');
    expect(res).toEqual({
      userTokens: [
        { text: 'economic', status: 'correct' },
        { text: 'grow', status: 'wrong' },
      ],
      expectedTokens: [
        { text: 'economic', status: 'correct' },
        { text: 'growth', status: 'wrong' },
      ],
      correctCount: 1,
      wrongCount: 1,
      missingCount: 0,
      extraCount: 0,
    });
  });

  it('handles missing and extra words while preserving original casing', () => {
    const res = comparePhraseWords('very meet demand', 'Meet the demand');
    expect(res).toEqual({
      userTokens: [
        { text: 'very', status: 'extra' },
        { text: 'meet', status: 'correct' },
        { text: 'demand', status: 'correct' },
      ],
      expectedTokens: [
        { text: 'Meet', status: 'correct' },
        { text: 'the', status: 'missing' },
        { text: 'demand', status: 'correct' },
      ],
      correctCount: 2,
      wrongCount: 0,
      missingCount: 1,
      extraCount: 1,
    });
  });

  it('reports all words correct when answer matches', () => {
    const res = comparePhraseWords('Gross domestic product', 'Gross Domestic Product');
    expect(res.correctCount).toBe(3);
    expect(res.wrongCount).toBe(0);
    expect(res.missingCount).toBe(0);
    expect(res.extraCount).toBe(0);
  });
});
